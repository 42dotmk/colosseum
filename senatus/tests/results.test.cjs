const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/utils/results.ts'), 'utf8');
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
