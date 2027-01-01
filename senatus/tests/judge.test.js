import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const load = (name, require) => {
  const source = fs.readFileSync(path.join(import.meta.dirname, `../src/utils/${name}.ts`), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(loaded, loaded.exports, require);
  return loaded.exports;
};

let queueIsDown = false;
let jobs = [];
const publish = async (_queue, job) => {
  if (queueIsDown) throw new Error('no connection');
  jobs.push(JSON.parse(job));
};
const { claimSubmission, judgeSubmission, QueueUnavailableError } = load('judge', (name) =>
  name === '@colosseum/queue' ? { connect: async () => ({ publish }) } : load(name),
);

/** The executions in the database, starting with one that already has a verdict. */
const createStrapi = (executions = ['earlier']) => {
  let created = 0;
  const documents = {
    'api::execution.execution': {
      findMany: async () => executions.map((documentId) => ({ documentId })),
      create: async () => {
        const documentId = `new${++created}`;
        executions.push(documentId);
        return { documentId };
      },
      delete: async ({ documentId }) => executions.splice(executions.indexOf(documentId), 1),
    },
    'api::language.language': {
      findOne: async ({ status }) => ({ codeName: 'cpp', entrypoint: `${status}.cpp` }),
    },
  };
  return {
    executions,
    documents: (type) => documents[type],
    config: { get: () => 'amqp://test' },
    log: { error: () => {} },
  };
};

const submission = { id: 1, documentId: 'a', language: { documentId: 'cpp' }, code: '' };
const testCases = [{ documentId: 't', input: '1' }];

test('new executions replace the earlier ones, for the published language', async () => {
  jobs = [];
  const strapi = createStrapi();
  assert.deepEqual(await judgeSubmission(strapi, submission, {}, testCases), ['new1']);
  assert.deepEqual(strapi.executions, ['new1']);
  assert.equal(jobs[0].options.entrypointFile, 'published.cpp');
});

test('the earlier verdict stays when the queue is down', async (t) => {
  queueIsDown = true;
  t.after(() => (queueIsDown = false));
  const strapi = createStrapi();
  await assert.rejects(judgeSubmission(strapi, submission, {}, testCases), QueueUnavailableError);
  assert.deepEqual(strapi.executions, ['earlier']);
});

test('large inputs are sent in several jobs that RabbitMQ accepts', async () => {
  jobs = [];
  const strapi = createStrapi([]);
  const inputs = [9, 9, 1, 1].map((megabytes) => '1\n'.repeat((megabytes * 1024 * 1024) / 3));
  const ids = await judgeSubmission(
    strapi,
    submission,
    {},
    inputs.map((input) => ({ documentId: 't', input })),
  );
  assert.deepEqual(
    jobs.map(({ input }) => input.map(({ filename }) => filename)),
    [['new1'], ['new2', 'new3', 'new4']],
  );
  assert.deepEqual(ids, ['new1', 'new2', 'new3', 'new4']);
  assert.equal(jobs[0].input[0].metadata.isInteractive, false);
  assert.ok(jobs.every((job) => Buffer.byteLength(JSON.stringify(job)) < 16 * 1024 * 1024));
});

test('large judge programs leave less room for the inputs of a job', async () => {
  jobs = [];
  const megabyte = 1024 * 1024;
  const problem = { isInteractive: true, interactorSource: 'x'.repeat(3 * megabyte) };
  const inputs = Array.from({ length: 2 }, () => 'x'.repeat(6.9 * megabyte));
  await judgeSubmission(
    createStrapi([]),
    submission,
    problem,
    inputs.map((input) => ({ documentId: 't', input })),
  );
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].input[0].metadata.isInteractive, true);
  assert.ok(jobs.every((job) => Buffer.byteLength(JSON.stringify(job)) < 16 * megabyte));
});

test('judging a submission twice at the same time leaves one set of executions', async () => {
  const strapi = createStrapi([]);
  const judge = () => judgeSubmission(strapi, submission, {}, testCases);
  assert.deepEqual(await Promise.all([judge(), judge()]), [['new1'], ['new2']]);
  assert.deepEqual(strapi.executions, ['new2']);
});

test('only an old claim that led to nothing can be claimed again', async () => {
  const claim = async (minutesAgo, executions) => {
    const triggeredAt = new Date(Date.now() - minutesAgo * 60_000);
    let expected;
    const strapi = {
      ...createStrapi(executions),
      db: {
        query: () => ({
          updateMany: async ({ where }) => {
            expected = where.triggeredAt;
            return { count: Number(expected?.getTime() === triggeredAt.getTime()) };
          },
        }),
      },
    };
    return claimSubmission(strapi, { ...submission, triggeredAt: triggeredAt.toISOString() });
  };
  assert.equal(await claim(1, []), false);
  assert.equal(await claim(20, ['earlier']), false);
  assert.equal(await claim(20, []), true);
});
