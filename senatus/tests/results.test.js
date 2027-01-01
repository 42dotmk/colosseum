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
const { isResultPassed, parseResults, saveResults } = results.exports;

test('only a clean run with the right output passes', () => {
  assert.equal(isResultPassed({ ok: true, stdout: '3\r\n' }, '3'), true);
  assert.equal(isResultPassed({ ok: true, stdout: '4' }, '3'), false);
  assert.equal(isResultPassed({ ok: false, stdout: '3' }, '3'), false);
  assert.equal(isResultPassed({ stdout: '3' }, '3'), false);
  assert.equal(isResultPassed({ ok: false, stdout: '' }, ''), false);
});

test('only spaces nobody can see are ignored', () => {
  const passes = (stdout) => isResultPassed({ ok: true, stdout }, '1 2\n\n 3\n');
  assert.equal(passes('1 2 \r\n\t\n 3  \n\n'), true);
  assert.equal(passes('1  2\n\n 3'), false);
  assert.equal(passes('1 2\n\n3'), false);
  assert.equal(passes('1 2\n 3'), false);
  const pyramid = '  *\n ***';
  assert.equal(isResultPassed({ ok: true, stdout: `\n${pyramid}\n` }, pyramid), true);
  assert.equal(isResultPassed({ ok: true, stdout: '*\n ***' }, pyramid), false);
  assert.equal(isResultPassed({ ok: true, stdout: ' \n\n' }, ''), true);
});

test('the interactor decides about an interactive problem', () => {
  const metadata = { isInteractive: true };
  assert.equal(isResultPassed({ ok: true, stdout: 'Accepted\n', metadata }, null), true);
  assert.equal(isResultPassed({ ok: false, stdout: 'Wrong Answer\n', metadata }, null), false);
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

test('a result nobody waits for does not hold back the others', async () => {
  const saved = {};
  const strapi = {
    documents: () => ({
      findOne: async ({ documentId }) => {
        if (documentId === 'deleted') return null;
        return documentId === 'untested' ? {} : { testCase: { output: '3' } };
      },
      update: async ({ documentId, data }) => {
        saved[documentId] = data.passed;
      },
    }),
  };
  const result = (executionId) => ({ ok: true, stdout: '3', metadata: { executionId } });
  await saveResults(strapi, [result('deleted'), {}, null, result('untested'), result('present')]);
  assert.deepEqual(saved, { untested: false, present: true });
});

test('output that the database refuses does not cost the verdict', async (t) => {
  t.mock.method(console, 'error', () => {});
  const saved = [];
  const strapi = {
    documents: () => ({
      findOne: async () => ({ testCase: { output: '3' } }),
      update: async ({ data }) => {
        if (data.stdout) throw Object.assign(new Error('invalid byte sequence'), { code: '22021' });
        saved.push(data);
      },
    }),
  };
  await saveResults(strapi, [{ ok: true, stdout: '3', metadata: { executionId: 'a' } }]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].passed, true);
  assert.match(saved[0].stderr, /could not be saved/);
});

test('long output is judged in full but stored shortened', async () => {
  const output = 'x'.repeat(1024 * 1024);
  const saved = [];
  const strapi = {
    documents: () => ({
      findOne: async () => ({ testCase: { output } }),
      update: async ({ data }) => saved.push(data),
    }),
  };
  await saveResults(strapi, [{ ok: true, stdout: output, metadata: { executionId: 'a' } }]);
  assert.equal(saved[0].passed, true);
  assert.ok(saved[0].stdout.length < 300 * 1024);
});

test('a result is delivered again when the database is down', async (t) => {
  t.mock.method(console, 'error', () => {});
  let down = true;
  let updates = 0;
  const strapi = {
    documents: () => ({
      findOne: async () => ({ testCase: { output: '3' } }),
      update: async () => {
        if (down) throw new Error('connection refused');
        updates++;
      },
    }),
  };
  const result = { ok: true, stdout: '3', metadata: { executionId: 'a' } };
  await assert.rejects(saveResults(strapi, [result]), /connection refused/);
  down = false;
  await saveResults(strapi, [result]);
  assert.equal(updates, 1);
});

test('a message without results is ignored', (t) => {
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(parseResults('{"result":[{"ok":true}]}'), [{ ok: true }]);
  for (const message of ['nonsense', 'null', '{}', '{"result":1}']) {
    assert.deepEqual(parseResults(message), []);
  }
});
