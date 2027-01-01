import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const source = fs.readFileSync(path.join(import.meta.dirname, '../src/utils/scoring.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const scoring = { exports: {} };
new Function('module', 'exports', outputText)(scoring, scoring.exports);
const { calculateSubmissionScore } = scoring.exports;

/** Test cases are named by their position; `passed` lists the ones that passed. */
const scoreOf = (testCases, passed, { eventEnded = true, ...problem } = {}) => {
  const { score, solved } = calculateSubmissionScore(
    {
      documentId: 'problem',
      testCases: testCases.map((testCase, index) => ({ documentId: `${index}`, ...testCase })),
      ...problem,
    },
    testCases.map((_, index) => ({
      processed: true,
      passed: passed.includes(index),
      testCase: { documentId: `${index}` },
    })),
    eventEnded,
  );
  return [score, solved];
};

test('without groups every test case gives points by its weight', () => {
  const testCases = [{ weight: 1 }, { weight: 2, group: null }, { weight: 2, group: '' }, {}];
  assert.deepEqual(scoreOf(testCases, [0, 2], { points: 60 }), [30, false]);
  assert.deepEqual(scoreOf(testCases, [0, 1, 2, 3]), [100, true]);
  assert.deepEqual(scoreOf(testCases, []), [0, false]);
  assert.deepEqual(scoreOf([], []), [0, false]);
});

test('a group gives its points only when all its test cases pass', () => {
  const testCases = [
    { weight: 1 },
    { weight: 1, group: 'a' },
    { weight: 2, group: ' a ' },
    { weight: 6, group: 'b' },
  ];
  assert.deepEqual(scoreOf(testCases, [0, 1]), [10, false]);
  assert.deepEqual(scoreOf(testCases, [1, 2]), [30, false]);
  assert.deepEqual(scoreOf(testCases, [1, 2, 3]), [90, false]);
  assert.deepEqual(scoreOf(testCases, [0, 1, 2, 3]), [100, true]);
});

test('a group is not given while one of its test cases has no result', () => {
  const testCases = [
    { documentId: 'first', group: 'a' },
    { documentId: 'added later', group: 'a' },
  ];
  const executions = [{ processed: true, passed: true, testCase: { documentId: 'first' } }];
  const { score, solved, allProcessed } = calculateSubmissionScore(
    { documentId: 'problem', testCases },
    executions,
    true,
  );
  assert.deepEqual([score, solved, allProcessed], [0, false, false]);
});

test('during the contest only the visible test cases of a group count', () => {
  const testCases = [{ group: 'a' }, { group: 'a', hidden: true }];
  assert.deepEqual(scoreOf(testCases, [0], { eventEnded: false }), [100, true]);
  assert.deepEqual(scoreOf(testCases, [0]), [0, false]);
  const fullLive = { eventEnded: false, leaderboardVisibilityMode: 'full_live' };
  assert.deepEqual(scoreOf(testCases, [0], fullLive), [0, false]);
});
