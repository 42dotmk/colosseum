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
    expect((await student.api.get('/api/submissions/executions')).status).toBe(400);
    expect((await createSubmission(problemId, 'no-such-language')).status).toBe(400);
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
