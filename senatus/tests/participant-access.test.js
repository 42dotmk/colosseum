import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);

const load = (file) => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '../src/utils', file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, require);
  return module.exports;
};

const { parseFilters, findParticipantPage } = load('participant-query.ts');
const view = load('participant-view.ts');
const { isUserAllowedForInviteOnly } = load('event-registration.ts');

test('filters: the forms the web app sends are accepted', () => {
  const allowed = ['documentId', 'problem.documentId'];
  assert.deepEqual(parseFilters({ problem: { documentId: { $eq: 'a' } } }, allowed), {
    problem: { documentId: { $eq: 'a' } },
  });
  assert.deepEqual(
    parseFilters({ problem: { documentId: { $in: { 0: 'a', 1: 'b' } } } }, allowed),
    {
      problem: { documentId: { $in: ['a', 'b'] } },
    },
  );
  assert.deepEqual(parseFilters(undefined, allowed), {});
});

test('filters: anything that could probe a protected field is rejected', () => {
  const allowed = ['documentId', 'problem.documentId'];
  for (const filters of [
    { output: { $startsWith: '4' } },
    { problem: { interactorSource: { $contains: 'x' } } },
    { problem: { testCases: { output: { $eq: '4' } } } },
    { $or: [{ output: '4' }] },
    { $and: [{ output: '4' }] },
    { $not: { output: '4' } },
    { problem: { $and: [{ checkerSource: 'x' }] } },
    { documentId: { $eq: { $ne: 'x' } } },
    { documentId: { $null: true } },
  ]) {
    assert.throws(() => parseFilters(filters, allowed), JSON.stringify(filters));
  }
});

test('invites: a username cannot pass for the email or document ID of someone else', () => {
  const alice = {
    id: 7,
    documentId: 'a1b2c3d4e5f6g7h8i9j0k1l2',
    username: 'alice',
    email: 'a@x.mk',
  };
  for (const entry of [alice.documentId, alice.username, alice.email]) {
    assert.ok(isUserAllowedForInviteOnly(alice, `someone, ${entry}`), entry);
  }
  for (const username of [alice.email, alice.documentId, ` ${alice.email.toUpperCase()}`]) {
    const mallory = { id: 8, documentId: 'z', username, email: 'm@x.mk' };
    assert.ok(
      !isUserAllowedForInviteOnly(mallory, `${alice.email}\n${alice.documentId}`),
      username,
    );
  }
});

test('usernames: names that look like another one are refused', () => {
  const { getUsernameProblem, normalizeUsername } = load('username.ts');
  const problem = (username) => getUsernameProblem(normalizeUsername(username));
  for (const username of ['alice', 'Ana Marija', 'Ѓорѓи_2', 'çelë.x-1', ' ａlice ', '山田たろう']) {
    assert.equal(problem(username), null, username);
  }
  assert.equal(normalizeUsername(' ａlice '), 'alice');
  for (const username of [
    'al\u200bice',
    'al\u3164ice',
    'al\u00adice',
    'a  lice',
    'аlice', // Cyrillic а
    'b\u0585b', // Armenian օ
    'alice@example.com',
    'a\nb',
    'x'.repeat(41),
  ]) {
    assert.ok(problem(username), JSON.stringify(username));
  }
});

test('pages: the scope always applies and the page size is capped', async () => {
  const calls = [];
  const strapi = {
    documents: () => ({
      findMany: async (query) => (calls.push(query), []),
      count: async (query) => (calls.push(query), 0),
    }),
  };
  const scope = { user: { documentId: 'me' } };
  await findParticipantPage(
    strapi,
    { query: { filters: { documentId: 'a' }, pagination: { pageSize: '5000' }, status: 'draft' } },
    'api::submission.submission',
    { filterable: ['documentId'], sortable: ['createdAt'], defaultSort: 'createdAt:asc', scope },
  );
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.deepEqual(call.filters.$and[1], scope);
    assert.equal(call.status, 'published');
  }
  assert.equal(calls[0].limit, 100);
});

test('views: hidden and locked test data and judge sources never get out', () => {
  const testCase = (name, hidden, locked) => ({
    documentId: name,
    input: `SECRET-${name}`,
    output: `SECRET-${name}`,
    explanation: `SECRET-${name}`,
    hidden,
    locked,
  });
  const hidden = testCase('hidden', true, false);
  const locked = testCase('locked', false, true);
  const visible = {
    ...testCase('visible', false, false),
    input: '1',
    output: '2',
    explanation: '',
  };
  const problem = {
    documentId: 'p',
    title: 'Sum',
    maxCpuTime: 0.5,
    maxMemory: null,
    interactorSource: 'SECRET',
    checkerSource: 'SECRET',
    newAttribute: 'SECRET',
    testCases: [visible, hidden, locked],
  };
  const executions = problem.testCases.map((entry) => ({
    documentId: `e-${entry.documentId}`,
    stdout: entry === visible ? '2' : 'SECRET',
    stderr: '',
    code: 'SECRET',
    testCase: entry,
  }));
  const submission = {
    documentId: 's',
    problem,
    executions: [...executions, { documentId: 'orphan', stdout: 'SECRET' }],
    user: { password: 'SECRET' },
  };
  const event = { documentId: 'ev', allowedRegistrationUsers: 'SECRET', problems: [problem] };

  const views = [
    view.problemView(problem),
    view.submissionView(submission, { score: 1, maxScore: 2 }),
    view.eventView(event),
    view.tutorialView({ documentId: 't', relatedProblem: problem }),
  ];
  assert.ok(!JSON.stringify(views).includes('SECRET'));
  assert.deepEqual(
    views[0].testCases.map((entry) => entry.documentId),
    ['visible', 'hidden'],
  );
  assert.deepEqual([views[0].maxCpuTime, views[0].maxMemory], [0.5, null]);
  assert.equal(views[1].executions.length, 2);
  assert.equal(views[0].testCases[0].output, '2');
});
