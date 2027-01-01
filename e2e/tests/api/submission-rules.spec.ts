import { test, expect } from '@playwright/test';
import { createAdminSession, loginUser, present, type LeaderboardRow } from '../../helpers/api';
import { DAY, HOUR, SOLUTIONS, SUM_TESTS, World, submitAndWait } from '../../helpers/world';

type Session = Awaited<ReturnType<typeof loginUser>>;

test.describe('submission rules, zero-point problems and unpublished changes', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let student: Session;
  let languageId: string;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    student = await loginUser('student');
    languageId = await world.language();
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  const liveProblem = async (title: string, points?: number) => {
    const eventId = await world.liveEvent(title, languageId);
    const problemId = await world.problem({ title, eventId, points, tests: SUM_TESTS });
    await world.register('student', eventId);
    return { eventId, problemId };
  };

  const createSubmission = async (problemId: string, language = languageId) =>
    student.api.post('/api/submissions', {
      data: { problem: problemId, code: SOLUTIONS.sum, language },
    });

  test('a problem worth 0 points gives no points, and counts as solved only when it is', async () => {
    const { eventId, problemId } = await liveProblem('zero points', 0);
    const studentRow = async () => {
      const { body } = await student.api.get(`/api/events/${eventId}/leaderboard`);
      expect(body.totals.maxPoints).toBe(0);
      expect(body.problems[0].points).toBe(0);
      return present(
        body.leaderboard.find((r: LeaderboardRow) => r.user.username === 'student'),
        'row of student',
      ) as LeaderboardRow;
    };

    await submitAndWait(student.api, problemId, languageId, SOLUTIONS.compileError);
    expect(await studentRow()).toMatchObject({ totalScore: 0, solvedCount: 0 });

    const solved = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    expect(await studentRow()).toMatchObject({ totalScore: 0, solvedCount: 1 });
    const { body } = await student.api.get(`/api/submissions/${solved.id}`);
    expect(body.data).toMatchObject({ score: 0, maxScore: 0 });
  });

  test('sending the same submission again does not judge it again', async () => {
    const { problemId } = await liveProblem('submit twice');
    const id = (await createSubmission(problemId)).body.data.documentId as string;
    const submit = () => student.api.post(`/api/submissions/submit?id=${id}`);

    const first = await Promise.all([submit(), submit(), submit()]);
    const later = await submit();
    expect([...first, later].map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(later.body.executions).toHaveLength(SUM_TESTS.length);

    const { body } = await world.admin.get(
      `/api/executions?filters[submission][documentId][$eq]=${id}&pagination[pageSize]=100`,
    );
    expect(body.data).toHaveLength(SUM_TESTS.length);
  });

  test('invalid requests are answered with an error status', async () => {
    const { problemId } = await liveProblem('error statuses');
    expect((await student.api.post('/api/submissions/submit')).status).toBe(400);
    expect((await student.api.post('/api/submissions/submit?id=doesnotexist')).status).toBe(404);
    expect((await createSubmission(problemId, 'no-such-language')).status).toBe(400);
  });

  test('one participant can only have a few submissions running, one per problem', async () => {
    const { eventId, problemId: first } = await liveProblem('running');
    const problems = [first];
    for (let i = 1; i < 5; i++) {
      problems.push(await world.problem({ title: `running ${i}`, eventId, tests: SUM_TESTS }));
    }
    await world.register('alice', eventId);
    const submit = async (problemId: string) => {
      const { body } = await student.api.post('/api/submissions', {
        data: { problem: problemId, code: SOLUTIONS.infiniteLoop, language: languageId },
      });
      return body.data.documentId as string;
    };
    const judge = async (id: string) =>
      (await student.api.post(`/api/submissions/submit?id=${id}`)).status;

    // Created before any of them runs, then all sent to the judge at once
    const same = [await submit(problems[0]), await submit(problems[0]), await submit(problems[0])];
    const others = [];
    for (const problemId of problems.slice(1)) others.push(await submit(problemId));

    const sameProblem = await Promise.all(same.map(judge));
    expect(sameProblem.sort()).toEqual([200, 429, 429]);
    const otherProblems = await Promise.all(others.map(judge));
    expect(otherProblems.sort()).toEqual([200, 200, 429, 429]);

    const refused = await createSubmission(problems[0]);
    expect(refused.status).toBe(429);
    expect(refused.body.error.message).toContain('still running');

    // Others are not affected, and it is possible again when the submissions are done
    const alice = await loginUser('alice');
    const other = await submitAndWait(alice.api, problems[0], languageId, SOLUTIONS.sum);
    expect(other.executions.map((e) => e.passed)).toEqual([true, true]);
    await expect
      .poll(async () => (await createSubmission(problems[0])).status, { timeout: 90_000 })
      .toBe(200);
  });

  test('source code that is too long or missing is refused', async () => {
    const { problemId } = await liveProblem('source size');
    const create = (code?: string) =>
      student.api.post('/api/submissions', {
        data: { problem: problemId, code, language: languageId },
      });
    expect((await create('x'.repeat(64 * 1024 + 1))).status).toBe(400);
    expect((await create('ж'.repeat(40 * 1024))).status).toBe(400);
    expect((await create()).status).toBe(400);
    expect((await create('x'.repeat(64 * 1024))).status).toBe(200);
  });

  test('a program that prints a null byte gets a verdict', async () => {
    const { problemId } = await liveProblem('null byte');
    const { executions } = await submitAndWait(
      student.api,
      problemId,
      languageId,
      '#include <cstdio>\nint main(){std::putchar(0);std::puts("3");}',
      { timeoutMs: 30_000 },
    );
    expect(executions.map((e) => e.passed)).toEqual([false, false]);
    expect(executions[0].stdout).toContain('\uFFFD3');
  });

  test('registering several times at once registers once', async () => {
    const eventId = await world.event({
      title: 'double registration',
      start: Date.now() + HOUR,
      end: Date.now() + DAY,
    });
    const answers = await Promise.all(
      Array.from({ length: 10 }, () => student.api.post(`/api/events/${eventId}/register`)),
    );
    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(200));
    const { body } = await world.admin.get(
      `/api/event-registrations?filters[event][documentId][$eq]=${eventId}`,
    );
    for (const { documentId } of body.data) {
      await world.admin.del(`/api/event-registrations/${documentId}`);
    }
    expect(body.data).toHaveLength(1);
  });

  test('a problem with languages of its own accepts only those', async () => {
    const other = await world.language({ name: 'Only for some problems (e2e)' });
    const { eventId, problemId } = await liveProblem('mixed languages');
    const create = (title: string) =>
      world.problem({ title, eventId, tests: SUM_TESTS, languages: [other] });
    // Two problems: a language must be able to belong to more than one
    for (const special of [await create('special'), await create('special too')]) {
      const { body } = await student.api.get(`/api/problems/${special}`);
      expect(body.data.supportedLanguages).toMatchObject([{ documentId: other }]);
      expect((await createSubmission(special)).status).toBe(400);
    }
    const [{ documentId }] = (
      await student.api.get(`/api/problems?filters[title][$eq]=special`)
    ).body.data.filter((problem: { title: string }) => problem.title === 'special');
    expect((await createSubmission(documentId, other)).status).toBe(200);

    const { body } = await student.api.get(`/api/problems/${problemId}`);
    expect(body.data.supportedLanguages).toMatchObject([{ documentId: languageId }]);
  });

  test('a problem is either SQL-only or standard, never both', async () => {
    const sql = await world.language({
      name: 'SQL (e2e)',
      codeName: 'sql',
      entrypoint: 'main.sql',
    });
    const openEvent = await world.liveEvent('mixed open');
    const mixedEvent = await world.liveEvent('mixed list', languageId);
    await world.admin.put(`/api/events/${mixedEvent}?status=published`, {
      data: { supportedLanguages: [languageId, sql] },
    });
    const sqlEvent = await world.liveEvent('sql only', sql);
    for (const id of [openEvent, mixedEvent, sqlEvent]) {
      await world.register('student', id);
    }

    const ordinaryOpen = await world.problem({
      title: 'ordinary open',
      eventId: openEvent,
      tests: SUM_TESTS,
    });
    expect((await createSubmission(ordinaryOpen, sql)).status).toBe(400);
    expect((await createSubmission(ordinaryOpen)).status).toBe(200);

    const ordinaryMixed = await world.problem({
      title: 'ordinary mixed',
      eventId: mixedEvent,
      tests: SUM_TESTS,
    });
    expect((await createSubmission(ordinaryMixed, sql)).status).toBe(400);
    expect((await createSubmission(ordinaryMixed)).status).toBe(200);

    const sqlProblem = await world.problem({
      title: 'sql problem',
      eventId: openEvent,
      tests: SUM_TESTS,
      languages: [sql, languageId],
    });
    expect(
      (await student.api.get(`/api/problems/${sqlProblem}`)).body.data.supportedLanguages,
    ).toMatchObject([{ documentId: sql }]);
    expect((await createSubmission(sqlProblem, sql)).status).toBe(200);
    expect((await createSubmission(sqlProblem)).status).toBe(400);

    const inheritedSql = await world.problem({
      title: 'inherited sql',
      eventId: sqlEvent,
      tests: SUM_TESTS,
    });
    expect((await createSubmission(inheritedSql, sql)).status).toBe(200);
    expect((await createSubmission(inheritedSql)).status).toBe(400);

    const interactive = await world.problem({
      title: 'interactive',
      eventId: openEvent,
      tests: SUM_TESTS,
      languages: [sql],
      interactive: { interactorSource: 'int main() {}' },
    });
    expect((await createSubmission(interactive, sql)).status).toBe(400);
    expect((await createSubmission(interactive)).status).toBe(200);
  });

  test('only the languages of the event are accepted', async () => {
    const { problemId } = await liveProblem('event languages');
    const other = await world.language({ name: 'Another language (e2e)' });
    expect((await createSubmission(problemId, other)).status).toBe(400);
    expect((await createSubmission(problemId)).status).toBe(200);
  });

  test('the training page works after a problem with submissions was deleted', async () => {
    const eventId = await world.endedEvent('deleted problem', languageId);
    const problemId = await world.problem({ title: 'deleted', eventId, tests: SUM_TESTS });
    const created = await student.api.post('/api/submissions', {
      data: { problem: problemId, code: SOLUTIONS.sum, language: languageId, mode: 'practice' },
    });
    expect(created.status).toBe(200);
    await world.admin.del(`/api/problems/${problemId}`);
    try {
      expect((await student.api.get('/api/training')).status).toBe(200);
    } finally {
      await world.admin.del(`/api/submissions/${created.body.data.documentId}`);
    }
  });

  test('a training problem stays solved after a failed attempt, also without points', async () => {
    const eventId = await world.endedEvent('training status', languageId);
    const problemId = await world.problem({
      title: 'no points',
      eventId,
      points: 0,
      tests: SUM_TESTS,
    });
    const isSolved = async () => {
      const { body } = await student.api.get('/api/training');
      return body.find((p: { documentId: string }) => p.documentId === problemId)?.solved;
    };
    const attempt = (code: string) =>
      submitAndWait(student.api, problemId, languageId, code, { practice: true });

    await attempt(SOLUTIONS.hardcodedSample);
    expect(await isSolved()).toBe(false);
    await attempt(SOLUTIONS.sum);
    expect(await isSolved()).toBe(true);
    await attempt(SOLUTIONS.hardcodedSample);
    expect(await isSolved()).toBe(true);
  });

  test('an event that is not published does not exist for participants', async () => {
    const eventId = await world.event({
      title: 'draft event',
      start: Date.now() - 3 * DAY,
      end: Date.now() - HOUR,
      draft: true,
    });
    const problemId = await world.problem({ title: 'in a draft event', eventId, tests: SUM_TESTS });

    for (const path of ['registration-status', 'leaderboard', 'questions']) {
      expect((await student.api.get(`/api/events/${eventId}/${path}`)).status, path).toBe(404);
    }
    expect((await student.api.post(`/api/events/${eventId}/register`)).status).toBe(404);
    const { body } = await student.api.get('/api/training');
    expect(body.map((p: { documentId: string }) => p.documentId)).not.toContain(problemId);
  });

  test('saving changes as a draft does not affect a running event', async () => {
    const { eventId, problemId } = await liveProblem('draft changes');
    await world.admin.put(`/api/events/${eventId}?status=draft`, {
      data: { end: new Date(Date.now() - HOUR).toISOString() },
    });
    const { body: tests } = await world.admin.get(
      `/api/test-cases?filters[problem][documentId][$eq]=${problemId}`,
    );
    for (const { documentId } of tests.data) {
      await world.admin.put(`/api/test-cases/${documentId}?status=draft`, {
        data: { output: 'not finished yet' },
      });
    }

    const result = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    expect(result.createStatus, JSON.stringify(result.createBody)).toBe(200);
    expect(result.executions.length).toBeGreaterThan(0);
    expect(result.executions.every((e) => e.passed)).toBe(true);
    const { body } = await student.api.get(`/api/events/${eventId}/leaderboard`);
    expect(body.event.eventEnded).toBe(false);
    expect(new Date(body.event.end).getTime()).toBeGreaterThan(Date.now() + HOUR);
  });
});
