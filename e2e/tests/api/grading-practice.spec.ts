import { test, expect } from '@playwright/test';
import {
  LeaderboardBody,
  LeaderboardRow,
  createAdminSession,
  loginUser,
  present,
} from '../../helpers/api';
import { DAY, HOUR, SOLUTIONS, SUM_TESTS, World, submitAndWait } from '../../helpers/world';

type Session = Awaited<ReturnType<typeof loginUser>>;

const rowOf = (leaderboard: LeaderboardBody, username: string): LeaderboardRow =>
  present(
    (leaderboard.leaderboard ?? leaderboard.rows ?? []).find(
      (r: LeaderboardRow) => r.user.username === username,
    ),
    `leaderboard row of ${username}`,
  );

test.describe('grading, practice mode and leaderboards', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let student: Session, alice: Session, bob: Session;
  let languageId: string;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    [student, alice, bob] = await Promise.all([
      loginUser('student'),
      loginUser('alice'),
      loginUser('bob'),
    ]);
    languageId = await world.language();
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  test('weighted scoring: live leaderboard counts visible tests, the final one counts all tests by weight', async () => {
    const eventId = await world.liveEvent('grading', languageId);
    const problemId = await world.problem({
      title: 'Sum (grading)',
      eventId,
      points: 120,
      tests: SUM_TESTS,
    }); // weights 1,2,3
    await world.register('student', eventId);
    await world.register('alice', eventId);

    // student: correct solution. alice: hard-coded answer that only passes the sample
    const full = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    const cheat = await submitAndWait(alice.api, problemId, languageId, SOLUTIONS.hardcodedSample);

    expect(full.executions.every((e) => e.passed)).toBe(true);
    const cheatVisible = cheat.executions.filter((e) => !e.testCase?.hidden);
    expect(cheatVisible.every((e) => e.passed)).toBe(true);

    // Live: only the visible sample counts, so the cheat looks perfect (this is what "public_only_live" means)
    const live = (await student.api.get(`/api/events/${eventId}/leaderboard`)).body;
    expect(rowOf(live, 'student').totalScore).toBe(120);
    expect(rowOf(live, 'alice').totalScore).toBe(120);

    // The event ends: every test counts with its weight. alice only passed weight 1 of 1+2+3
    await world.admin.put(`/api/events/${eventId}`, {
      data: { end: new Date(Date.now() - 1000).toISOString() },
    });
    const final = (await student.api.get(`/api/events/${eventId}/leaderboard`)).body;
    expect(rowOf(final, 'student').totalScore).toBe(120);
    expect(rowOf(final, 'alice').totalScore).toBeCloseTo(20, 1); // 1/6 * 120
    const ranks = (final.leaderboard ?? final.rows).map((r: LeaderboardRow) => r.user.username);
    expect(ranks.indexOf('student')).toBeLessThan(ranks.indexOf('alice'));
  });

  test('always printing YES gives no points when the test cases are in a group', async () => {
    const eventId = await world.liveEvent('groups', languageId);
    const problemId = await world.problem({
      title: 'Is it even?',
      eventId,
      tests: [
        { input: '2\n', output: 'YES\n', weight: 1 },
        { input: '4\n', output: 'YES\n', weight: 1, group: 'parity' },
        { input: '7\n', output: 'NO\n', weight: 2, group: 'parity' },
      ],
    });
    await world.register('student', eventId);
    await world.register('alice', eventId);

    const even =
      '#include <iostream>\nint main(){int n;std::cin>>n;std::cout<<(n%2?"NO":"YES")<<"\\n";}';
    const guess = '#include <iostream>\nint main(){std::cout<<"YES\\n";}';
    await submitAndWait(student.api, problemId, languageId, even);
    const guessed = await submitAndWait(alice.api, problemId, languageId, guess);

    // Two of three pass, but only the one outside the group gives its weight of 1 of 1+1+2
    expect(guessed.executions.filter((e) => e.passed)).toHaveLength(2);
    expect(guessed.executions.filter((e) => e.testCase?.group === 'parity')).toHaveLength(2);
    const submission = (await alice.api.get(`/api/submissions/${guessed.id}`)).body.data;
    expect([submission.score, submission.maxScore]).toEqual([25, 100]);
    const board = (await student.api.get(`/api/events/${eventId}/leaderboard`)).body;
    expect(rowOf(board, 'student').totalScore).toBe(100);
    expect(rowOf(board, 'alice').totalScore).toBe(25);
  });

  test('of equal scores the first is ahead, whatever the CPU time and failed attempts at other problems', async () => {
    const eventId = await world.liveEvent('ties', languageId);
    const tests = [{ input: '1 2\n', output: '3\n4\n' }];
    const solved = await world.problem({ title: 'solved', eventId, tests });
    const failed = await world.problem({ title: 'failed', eventId, tests });
    await world.register('student', eventId);
    await world.register('alice', eventId);

    // Needs much more CPU time, and has spaces at the end of a line
    const slow =
      '#include <cstdio>\nint main(){volatile long long x=0;for(long long i=0;i<300000000;i++)x=x+1;puts("3 ");puts("4");}';
    const first = await submitAndWait(student.api, solved, languageId, slow);
    expect(first.executions[0].passed).toBe(true);
    const fast = '#include <cstdio>\nint main(){puts("3");puts("4");}';
    await submitAndWait(alice.api, solved, languageId, fast);
    await submitAndWait(student.api, failed, languageId, SOLUTIONS.sum);

    const board = (await student.api.get(`/api/events/${eventId}/leaderboard`)).body;
    expect(rowOf(board, 'student')).toMatchObject({ rank: 1, totalScore: 100 });
    expect(rowOf(board, 'alice')).toMatchObject({ rank: 2, totalScore: 100 });
  });

  test('a failed attempt does not put anybody ahead of participants who registered earlier', async () => {
    const eventId = await world.liveEvent('failed attempts', languageId);
    const problemId = await world.problem({ title: 'Sum (failed)', eventId, tests: SUM_TESTS });
    await world.register('student', eventId);
    await world.register('alice', eventId);
    await submitAndWait(alice.api, problemId, languageId, SOLUTIONS.compileError);

    const board = (await student.api.get(`/api/events/${eventId}/leaderboard`)).body;
    expect(rowOf(board, 'student')).toMatchObject({ rank: 1, totalScore: 0, reachedAt: null });
    expect(rowOf(board, 'alice')).toMatchObject({ rank: 2, totalScore: 0, reachedAt: null });
  });

  test('a problem with more test data than fits into one message is judged', async () => {
    const eventId = await world.liveEvent('large tests', languageId);
    const problemId = await world.problem({
      title: 'Sum (large)',
      eventId,
      tests: [1, 2, 3].map((n) => ({
        input: `${n} 2\n${'7 '.repeat(3_000_000)}`,
        output: `${n + 2}\n`,
        hidden: true,
      })),
    });
    await world.register('student', eventId);
    const run = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    expect(run.executions.map((e) => e.passed)).toEqual([true, true, true]);
  });

  test('the best submission counts, and hidden tests count live when the problem says so', async () => {
    const eventId = await world.liveEvent('best submission', languageId);
    const [visibleOnly, allTests] = [
      await world.problem({ title: 'visible tests', eventId, points: 60, tests: SUM_TESTS }),
      await world.problem({ title: 'all tests', eventId, points: 60, tests: SUM_TESTS }),
    ];
    await world.admin.put(`/api/problems/${allTests}?status=published`, {
      data: { leaderboardVisibilityMode: 'full_live' },
    });
    await world.register('student', eventId);
    await world.register('alice', eventId);

    // student: right, then worse. alice: only ever passes the sample, which is weight 1 of 1+2+3
    for (const problemId of [visibleOnly, allTests]) {
      await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
      await submitAndWait(student.api, problemId, languageId, SOLUTIONS.compileError);
      await submitAndWait(alice.api, problemId, languageId, SOLUTIONS.hardcodedSample);
    }

    // Opened by several participants at once: everyone gets the same complete answer
    const boards = await Promise.all(
      [student, alice, student, alice].map(
        async ({ api }) => (await api.get(`/api/events/${eventId}/leaderboard`)).body,
      ),
    );
    for (const board of boards) {
      expect(board).toEqual(boards[0]);
      expect(rowOf(board, 'student')).toMatchObject({ rank: 1, totalScore: 120, solvedCount: 2 });
      expect(rowOf(board, 'alice')).toMatchObject({ rank: 2, totalScore: 70, solvedCount: 1 });
    }
  });

  test('practice submissions never touch an event leaderboard, and only count for the training leaderboard', async () => {
    const endedId = await world.endedEvent('practice', languageId);
    const problemId = await world.problem({
      title: 'Sum (practice)',
      eventId: endedId,
      tests: SUM_TESTS,
    });
    await world.register('bob', endedId);
    const liveId = await world.liveEvent('practice-live', languageId);
    const liveProblem = await world.problem({
      title: 'Sum (practice live)',
      eventId: liveId,
      tests: SUM_TESTS,
    });
    await world.register('bob', liveId);

    const before = (await bob.api.get(`/api/events/${endedId}/leaderboard`)).body;
    expect(rowOf(before, 'bob')?.totalScore ?? 0).toBe(0);

    // Not allowed: competing in an event that has ended
    const late = await submitAndWait(bob.api, problemId, languageId, SOLUTIONS.sum);
    expect(late.createStatus).toBe(403);

    // Not allowed: claiming practice for an event that is still running
    const early = await submitAndWait(bob.api, liveProblem, languageId, SOLUTIONS.sum, {
      practice: true,
    });
    expect(early.createStatus).toBe(403);

    // Allowed: practice on the ended event
    const practice = await submitAndWait(bob.api, problemId, languageId, SOLUTIONS.sum, {
      practice: true,
    });
    expect(practice.createStatus).toBe(200);
    expect(practice.executions.length).toBeGreaterThan(0);
    expect(practice.executions.every((e) => e.passed)).toBe(true);

    const subs = await bob.api.get(
      `/api/submissions?filters[problem][documentId][$eq]=${problemId}&populate=event`,
    );
    expect(subs.body.data).toHaveLength(1);
    expect(subs.body.data[0].event ?? null).toBeNull(); // practice submissions are not attached to the event
    expect(subs.body.data[0].metadata.mode).toBe('practice');

    // the ended event leaderboard did not change, nor did the live event's
    const after = (await bob.api.get(`/api/events/${endedId}/leaderboard`)).body;
    expect(rowOf(after, 'bob')?.totalScore ?? 0).toBe(0);
    expect(rowOf(after, 'bob')?.solvedCount ?? 0).toBe(0);
    const liveBoard = (await bob.api.get(`/api/events/${liveId}/leaderboard`)).body;
    expect(rowOf(liveBoard, 'bob')?.totalScore ?? 0).toBe(0);

    // ... while the training leaderboard does show the practice solve
    const training = (await bob.api.get('/api/events/training-leaderboard')).body;
    const bobTraining = training.leaderboard.find((r: LeaderboardRow) => r.user.username === 'bob');
    expect(bobTraining?.solvedCount ?? 0).toBeGreaterThanOrEqual(1);
  });

  test('a training problem is solved when every test passes, on the training page and the leaderboard', async () => {
    const eventId = await world.endedEvent('training-solved', languageId);
    const problemId = await world.problem({
      title: 'Sum (training)',
      eventId,
      tests: SUM_TESTS,
    });
    const solved = async () => {
      const board = (await student.api.get('/api/events/training-leaderboard')).body;
      const row = board.leaderboard.find((r: LeaderboardRow) => r.user.username === 'student');
      const problems = (await student.api.get('/api/training')).body;
      return {
        page: problems.find((p: { documentId: string }) => p.documentId === problemId).solved,
        leaderboard: row?.solvedCount ?? 0,
      };
    };
    const { leaderboard } = await solved();

    const sampleOnly = await submitAndWait(
      student.api,
      problemId,
      languageId,
      SOLUTIONS.hardcodedSample,
      { practice: true },
    );
    expect(sampleOnly.executions.filter((e) => e.passed)).toHaveLength(1);
    expect(await solved()).toEqual({ page: false, leaderboard });

    await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum, { practice: true });
    expect(await solved()).toEqual({ page: true, leaderboard: leaderboard + 1 });
  });

  test('a competition submission is not a practice submission: it does not appear on the training leaderboard', async () => {
    const trainingBefore = (await alice.api.get('/api/events/training-leaderboard')).body;
    const aliceBefore =
      trainingBefore.leaderboard.find((r: LeaderboardRow) => r.user.username === 'alice')
        ?.solvedCount ?? 0;

    const eventId = await world.event({
      title: 'compete-only',
      start: Date.now() - HOUR,
      end: Date.now() + DAY,
      languageId,
    });
    const problemId = await world.problem({
      title: 'Sum (compete only)',
      eventId,
      tests: SUM_TESTS,
    });
    await world.register('alice', eventId);
    const run = await submitAndWait(alice.api, problemId, languageId, SOLUTIONS.sum);
    expect(run.executions.every((e) => e.passed)).toBe(true);

    const trainingAfter = (await alice.api.get('/api/events/training-leaderboard')).body;
    const aliceAfter =
      trainingAfter.leaderboard.find((r: LeaderboardRow) => r.user.username === 'alice')
        ?.solvedCount ?? 0;
    expect(aliceAfter).toBe(aliceBefore);
  });

  test('compile errors and wrong answers fail without leaking details of hidden tests', async () => {
    const eventId = await world.liveEvent('failures', languageId);
    const problemId = await world.problem({ title: 'Sum (failures)', eventId, tests: SUM_TESTS });
    await world.register('student', eventId);

    const broken = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.compileError);
    expect(broken.executions.every((e) => !e.passed)).toBe(true);
    const visible = present(broken.executions.find((e) => !e.testCase?.hidden));
    expect(visible.stderr).toContain('error');
    const hidden = broken.executions.filter((e) => e.testCase?.hidden);
    for (const e of hidden) {
      expect(e.stderr).toBe('');
      expect(e.stdout).toBe('');
    }
  });
});
