import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const source = fs.readFileSync(
  path.join(import.meta.dirname, '../src/utils/supported-languages.ts'),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = { exports: {} };
new Function('module', 'exports', outputText)(mod, mod.exports);
const { findSupportedLanguages } = mod.exports;

const cpp = { documentId: 'cpp', codeName: 'cpp' };
const python = { documentId: 'python', codeName: 'python' };
const sql = { documentId: 'sql', codeName: 'sql' };

const ids = (languages) => languages.map(({ documentId }) => documentId);

test('standard problem with empty contest languages returns [] (all non-SQL)', () => {
  assert.deepEqual(ids(findSupportedLanguages({ event: { supportedLanguages: [] } })), []);
  assert.deepEqual(ids(findSupportedLanguages({})), []);
});

test('standard problem inherits contest non-SQL languages and strips SQL', () => {
  assert.deepEqual(ids(findSupportedLanguages({ event: { supportedLanguages: [cpp, python] } })), [
    'cpp',
    'python',
  ]);
  assert.deepEqual(
    ids(findSupportedLanguages({ event: { supportedLanguages: [cpp, python, sql] } })),
    ['cpp', 'python'],
  );
});

test('problem with no languages in an SQL-only contest is SQL-only', () => {
  assert.deepEqual(ids(findSupportedLanguages({ event: { supportedLanguages: [sql] } })), ['sql']);
});

test('problem listing SQL is SQL-only, even if the problem or contest lists other languages', () => {
  assert.deepEqual(
    ids(findSupportedLanguages({ supportedLanguages: [sql], event: { supportedLanguages: [] } })),
    ['sql'],
  );
  assert.deepEqual(
    ids(
      findSupportedLanguages({
        supportedLanguages: [sql],
        event: { supportedLanguages: [cpp, python] },
      }),
    ),
    ['sql'],
  );
  assert.deepEqual(
    ids(
      findSupportedLanguages({
        supportedLanguages: [sql, cpp],
        event: { supportedLanguages: [cpp, python] },
      }),
    ),
    ['sql'],
  );
});

test('problem listing standard languages in an SQL-only contest stays standard', () => {
  assert.deepEqual(
    ids(
      findSupportedLanguages({
        supportedLanguages: [python],
        event: { supportedLanguages: [sql] },
      }),
    ),
    ['python'],
  );
});

test('interactive problem is always standard and never allows SQL', () => {
  assert.deepEqual(
    ids(
      findSupportedLanguages({
        isInteractive: true,
        supportedLanguages: [sql],
        event: { supportedLanguages: [cpp, sql] },
      }),
    ),
    ['cpp'],
  );
  assert.deepEqual(
    ids(
      findSupportedLanguages({
        isInteractive: true,
        supportedLanguages: [sql],
        event: { supportedLanguages: [] },
      }),
    ),
    [],
  );
});
