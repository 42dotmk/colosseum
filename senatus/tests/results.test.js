import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

const source = fs.readFileSync(path.join(import.meta.dirname, '../src/utils/results.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const results = { exports: {} };
new Function('module', 'exports', 'require', outputText)(results, results.exports, require);
const { isResultPassed, saveResults } = results.exports;

test('only a clean run with the right output passes', () => {
  assert.equal(isResultPassed({ ok: true, stdout: '3\r\n' }, '3'), true);
  assert.equal(isResultPassed({ ok: true, stdout: '4' }, '3'), false);
  assert.equal(isResultPassed({ ok: false, stdout: '3' }, '3'), false);
  assert.equal(isResultPassed({ stdout: '3' }, '3'), false);
  assert.equal(isResultPassed({ ok: false, stdout: '' }, ''), false);
});

test('a second result does not change the first', async () => {
  let updates = 0;
  const strapi = {
    documents: () => ({
      findOne: async () => ({ processed: updates > 0, testCase: { output: '3' } }),
      update: async () => updates++,
    }),
  };
  const result = { ok: true, stdout: '3', metadata: { executionId: 'a' } };
  await Promise.all([saveResults(strapi, [result]), saveResults(strapi, [result])]);
  await saveResults(strapi, [{ ...result, ok: false }]);
  assert.equal(updates, 1);
});

test('a result that cannot be saved does not hold back the others', async (t) => {
  t.mock.method(console, 'error', () => {});
  const saved = {};
  const strapi = {
    documents: () => ({
      findOne: async ({ documentId }) =>
        documentId === 'missing' ? null : { testCase: { output: '3' } },
      update: async ({ documentId, data }) => {
        saved[documentId] = data.passed;
      },
    }),
  };
  const result = (executionId) => ({ ok: true, stdout: '3', metadata: { executionId } });
  await saveResults(strapi, [result('missing'), {}, result('present')]);
  assert.deepEqual(saved, { present: true });
});
