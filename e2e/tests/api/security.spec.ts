import { test, expect } from '@playwright/test';
import {
  ExecutionRow,
  ProblemRow,
  STRAPI,
  TestCaseRow,
  USERS,
  anonymous,
  createAdminSession,
  loginUser,
  present,
  type Api,
} from '../../helpers/api';
import { SOLUTIONS, SUM_TESTS, World, submitAndWait } from '../../helpers/world';

type Session = Awaited<ReturnType<typeof loginUser>>;

test.describe('security, least privilege and multi-user isolation', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let student: Session, alice: Session, mallory: Session;
  let eventId: string, problemId: string, languageId: string;
  let studentSubmissionId: string;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    [student, alice, mallory] = await Promise.all([
      loginUser('student'),
      loginUser('alice'),
      loginUser('mallory'),
    ]);

    languageId = await world.language();
    eventId = await world.liveEvent('security', languageId);
    problemId = await world.problem({ title: 'Sum (security)', eventId, tests: SUM_TESTS });
    await world.register('student', eventId);
    await world.register('alice', eventId);

    const result = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    studentSubmissionId = result.id;
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  test.describe('hidden and locked test cases', () => {
    test('problem endpoint shows the sample only and drops locked tests', async () => {
      const res = await student.api.get(`/api/problems/${problemId}?populate=*`);
      expect(res.status).toBe(200);
      const tests = res.body.data.testCases as TestCaseRow[];
      expect(tests).toHaveLength(2); // visible + hidden, locked is dropped
      const visible = tests.filter((t) => !t.hidden);
      const hidden = tests.filter((t) => t.hidden);
      expect(visible).toHaveLength(1);
      expect(visible[0].input).toBe('1 2\n');
      expect(hidden).toHaveLength(1);
      expect(hidden[0].input ?? null).toBeNull();
      expect(hidden[0].output ?? null).toBeNull();
      expect(res.text).not.toContain('100 200');
      expect(res.text).not.toContain('"30\\n"');
    });

    test('GET /api/test-cases does not leak hidden or locked data', async () => {
      const res = await student.api.get(
        '/api/test-cases?pagination[pageSize]=100&populate=problem',
      );
      expect(res.status).toBe(200);
      for (const tc of res.body.data) {
        expect(tc.locked).not.toBe(true);
        if (tc.hidden) {
          expect(tc.input ?? null).toBeNull();
          expect(tc.output ?? null).toBeNull();
        }
      }
      expect(res.text).not.toContain('100 200');
    });

    test('execution results of hidden tests carry no stdout, input or expected output', async () => {
      const ex = await student.api.get(
        `/api/executions?filters[submission][documentId][$eq]=${studentSubmissionId}&populate[testCase]=true`,
      );
      const hiddenRows = ex.body.data.filter((e: ExecutionRow) => e.testCase?.hidden);
      expect(hiddenRows.length).toBeGreaterThan(0);
      for (const row of hiddenRows) {
        expect(row.stdout).toBe('');
        expect(row.stderr).toBe('');
        expect(row.testCase.input ?? null).toBeNull();
        expect(row.testCase.output ?? null).toBeNull();
      }
      expect(ex.body.data.some((e: ExecutionRow) => e.testCase?.locked)).toBe(false);
      expect(ex.body.meta.pagination.total).toBe(ex.body.data.length); // nor are locked ones counted
    });

    test('a participant program cannot read the hidden test inputs of its own submission', async () => {
      const snoop = [
        '#include <iostream>',
        '#include <fstream>',
        '#include <filesystem>',
        'namespace fs = std::filesystem;',
        'int main(){try{for(auto&e:fs::directory_iterator("/exc/input")){std::ifstream in(e.path());std::string line;while(std::getline(in,line))std::cout<<"LEAK:"<<line<<"\\n";}}catch(...){std::cout<<"blocked\\n";}}',
      ].join('\n');
      const run = await submitAndWait(student.api, problemId, languageId, snoop);
      for (const e of run.executions) {
        expect(e.stdout).not.toContain('LEAK');
      }
      const visible = present(run.executions.find((e) => !e.testCase?.hidden));
      expect(visible.stdout).toContain('blocked');
    });

    test('GraphQL is not exposed (it would bypass the REST sanitizers)', async () => {
      const res = await student.api.post('/graphql', {
        query: '{ testCases { input output hidden locked } }',
      });
      expect([400, 404, 405]).toContain(res.status);
      const body = JSON.stringify(res.body ?? {});
      expect(body).not.toContain('"input"');
    });

    test('judge-side sources are never part of problem responses', async () => {
      const res = await student.api.get(`/api/problems/${problemId}?populate=*`);
      expect(res.body.data.interactorSource ?? null).toBeNull();
      expect(res.body.data.checkerSource ?? null).toBeNull();
    });
  });

  test.describe('other participants', () => {
    test('cannot list or open a participant’s submission', async () => {
      const list = await alice.api.get(
        `/api/submissions?filters[problem][documentId][$eq]=${problemId}`,
      );
      expect(list.body.data).toHaveLength(0);
      expect((await alice.api.get(`/api/submissions/${studentSubmissionId}`)).status).toBe(404);
    });

    test('cannot read or re-run another participant’s executions', async () => {
      const res = await alice.api.get(
        `/api/executions?filters[submission][documentId][$eq]=${studentSubmissionId}&populate[testCase]=true`,
      );
      expect(res.body?.data ?? []).toHaveLength(0);
      expect((await alice.api.get('/api/executions')).status).toBe(403); // submission filter is mandatory
      expect([403, 404]).toContain(
        (await alice.api.post(`/api/submissions/submit?id=${studentSubmissionId}`)).status,
      );
    });

    test('cannot read or modify another user’s account', async () => {
      expect([403, 404]).toContain((await alice.api.get(`/api/users/${student.id}`)).status);
      expect([403, 404]).toContain(
        (await alice.api.put(`/api/users/${student.id}`, { username: 'hacked' })).status,
      );
      expect((await alice.api.get('/api/users')).status).toBe(403);
      const self = await alice.api.get('/api/users/me');
      expect(self.body.email).toBe(USERS.alice.email);
    });

    test('can still update their own profile', async () => {
      const res = await alice.api.put(`/api/users/${alice.id}`, { username: 'alice' });
      expect(res.status).toBe(200);
    });

    test('can save a picture with their account, but only the address of one', async () => {
      const save = (avatarUrl: unknown) =>
        alice.api.put(`/api/users/${alice.id}`, { avatarUrl, blocked: true });
      const avatarUrl = `https://example.com/${'a'.repeat(300)}.png`;
      expect((await save(avatarUrl)).body).toMatchObject({ username: 'alice', avatarUrl });
      for (const wrong of [
        'javascript:alert(1)',
        'https://a b',
        'https://example.com:bad/a.png',
        `https://${'a'.repeat(2000)}`,
        5,
      ]) {
        expect((await save(wrong)).status).toBe(400);
      }
      expect((await alice.api.get('/api/users/me')).body).toMatchObject({
        avatarUrl,
        blocked: false,
      });
      expect((await save('')).body.avatarUrl).toBeNull();
    });
  });

  test.describe('outsiders', () => {
    test('an unregistered user cannot open, list or submit', async () => {
      expect((await mallory.api.get(`/api/problems/${problemId}`)).status).toBe(403);
      const list = await mallory.api.get(
        `/api/problems?filters[event][documentId][$eq]=${eventId}`,
      );
      expect(list.body?.data ?? []).toHaveLength(0);
      const attempt = await submitAndWait(mallory.api, problemId, languageId, SOLUTIONS.sum);
      expect(attempt.createStatus).toBe(403);
    });

    test('an invite-only event does not exist for others, also when it is over', async () => {
      const ended = await world.endedEvent('invited and over', languageId);
      await world.admin.put(`/api/events/${ended}?status=published`, {
        data: { registrationMode: 'invite_only', allowedRegistrationUsers: USERS.student.email },
      });
      const secret = await world.problem({ title: 'Invited', eventId: ended, tests: SUM_TESTS });
      const open = await world.endedEvent('open and over', languageId);
      const empty = await world.problem({ title: 'No tests', eventId: open });
      const practice = (api: typeof alice.api, problem = secret) =>
        api.post('/api/submissions', {
          data: { problem, language: languageId, code: SOLUTIONS.sum, mode: 'practice' },
        });
      const board = async (api: typeof alice.api) =>
        (await api.get('/api/events/training-leaderboard')).body.totals.problems as number;
      const training = async (api: typeof alice.api) =>
        (await api.get('/api/training')).body.map((p: ProblemRow) => p.documentId) as string[];

      expect((await alice.api.get(`/api/events/${ended}/registration-status`)).status).toBe(404);
      expect((await alice.api.post(`/api/events/${ended}/register`)).status).toBe(404);
      expect((await alice.api.get(`/api/problems/${secret}`)).status).toBe(404);
      const list = `/api/problems?filters[documentId][$eq]=${secret}`;
      expect((await alice.api.get(list)).body.data).toHaveLength(0);
      const tests = `/api/test-cases?filters[problem][documentId][$eq]=${secret}`;
      expect((await alice.api.get(tests)).body.data).toHaveLength(0);
      const refused = await practice(alice.api);
      const missing = await practice(alice.api, 'doesnotexist');
      expect(refused.status).toBe(404);
      expect(missing).toMatchObject({ status: 404, body: refused.body });
      expect(await training(alice.api)).not.toContain(secret);

      // Invited participants can practice. A problem without tests cannot be solved by anybody
      expect((await student.api.get(`/api/problems/${secret}`)).status).toBe(200);
      expect((await practice(student.api)).status).toBe(200);
      const mine = await training(student.api);
      expect(mine).toContain(secret);
      expect(mine).not.toContain(empty);

      // Everybody gets the same ranking, without it. Saved code is not judged for somebody who lost access
      const ranked = await board(student.api);
      expect(await board(alice.api)).toBe(ranked);
      const setMode = (registrationMode: string) =>
        world.admin.put(`/api/events/${ended}?status=published`, { data: { registrationMode } });
      await setMode('open');
      expect(await board(alice.api)).toBe(ranked + 1);
      const saved = (await practice(alice.api)).body.data.documentId as string;
      await setMode('invite_only');
      expect((await alice.api.post(`/api/submissions/submit?id=${saved}`)).status).toBe(404);
    });

    test('a participant can have five questions without an answer', async () => {
      const qa = await world.liveEvent('questions', languageId);
      await world.register('student', qa);
      const ask = () =>
        student.api.post(`/api/events/${qa}/questions`, { data: { question: 'Limits (e2e)?' } });
      const statuses = (await Promise.all(Array.from({ length: 8 }, ask))).map((r) => r.status);
      expect(statuses.sort()).toEqual([200, 200, 200, 200, 200, 429, 429, 429]);

      const asked = (
        await world.admin.get(`/api/event-questions?filters[event][documentId][$eq]=${qa}`)
      ).body.data as { documentId: string }[];
      await world.admin.put(`/api/event-questions/${asked[0].documentId}`, {
        data: { answer: 'Yes' },
      });
      expect((await ask()).status).toBe(200);
      const all = await world.admin.get(
        `/api/event-questions?filters[event][documentId][$eq]=${qa}`,
      );
      for (const { documentId } of all.body.data) {
        await world.admin.del(`/api/event-questions/${documentId}`);
      }
    });

    test('a username that looks like that of someone else is refused', async () => {
      const anon = await anonymous();
      const n = Date.now();
      const register = (username: string, i: number) =>
        anon.post('/api/auth/local/register', {
          username,
          email: `e2e-${n}-${i}@example.com`,
          password: 'Passw0rd!',
        });
      for (const [i, name] of ['STUDENT', 'student ', 'stu\u200bdent', 'ｓtudent'].entries()) {
        expect((await register(name, i)).status, JSON.stringify(name)).toBe(400);
      }
      for (const username of ['Student', 'ali\u200bce']) {
        const renamed = await alice.api.put(`/api/users/${alice.id}`, { username });
        expect(renamed.status, username).toBe(400);
      }

      // Two at once
      const name = `E2e ${n}`;
      const both = await Promise.all([register(name, 10), register(name.toLowerCase(), 11)]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
      const user = both.find((r) => r.status === 200)!.body.user;
      expect(user.username.toLowerCase()).toBe(name.toLowerCase());
      await world.admin.del(`/api/users/${user.id}`);
    });

    test('a registered user taken off the invite list cannot open or list the problems', async () => {
      const inviteEvent = await world.liveEvent('invite only', languageId);
      const invite = (allowedRegistrationUsers: string) =>
        world.admin.put(`/api/events/${inviteEvent}?status=published`, {
          data: { registrationMode: 'invite_only', allowedRegistrationUsers },
        });
      expect((await invite(USERS.alice.email)).status).toBe(200);
      const inviteProblem = await world.problem({
        title: 'Invited',
        eventId: inviteEvent,
        tests: SUM_TESTS,
      });
      await world.register('alice', inviteEvent);

      const problems = `/api/problems?filters[event][documentId][$eq]=${inviteEvent}`;
      const testCases = `/api/test-cases?filters[problem][documentId][$eq]=${inviteProblem}`;
      expect((await alice.api.get(problems)).body.data).toHaveLength(1);
      expect((await alice.api.get(testCases)).body.data.length).toBeGreaterThan(0);
      const statement = 'Created by the e2e suite'; // the description World gives to a problem
      expect((await alice.api.get(`/api/events/${inviteEvent}`)).text).toContain(statement);

      expect((await invite(USERS.student.email)).status).toBe(200);
      expect((await alice.api.get(`/api/problems/${inviteProblem}`)).status).toBe(403);
      expect((await alice.api.get(problems)).body.data).toHaveLength(0);
      expect((await alice.api.get(testCases)).body.data).toHaveLength(0);
      for (const path of [
        `/api/events/${inviteEvent}`,
        `/api/events?filters[documentId][$eq]=${inviteEvent}`,
      ]) {
        const event = await alice.api.get(path);
        expect(event.status, path).toBe(200);
        expect(event.text, path).not.toContain(statement);
      }
    });

    test('anonymous requests are refused', async () => {
      const anon: Api = await anonymous();
      for (const path of [
        '/api/submissions',
        '/api/executions',
        `/api/problems/${problemId}`,
        '/api/test-cases',
        '/api/event-registrations',
        '/api/training',
        '/api/events/training-leaderboard',
      ]) {
        expect([401, 403], path).toContain((await anon.get(path)).status);
      }
      expect([401, 403]).toContain((await anon.get(`/api/events/${eventId}/leaderboard`)).status);
    });

    test('an event that has not started exposes neither problems nor their statements', async () => {
      const futureProblem = await world.problem({ title: 'Future secret', tests: SUM_TESTS });
      const futureEvent = await world.event({
        title: 'future',
        start: Date.now() + 86_400_000,
        end: Date.now() + 2 * 86_400_000,
        languageId,
      });
      await world.admin.put(`/api/problems/${futureProblem}`, { data: { event: futureEvent } });
      await world.register('alice', futureEvent);

      const ev = await alice.api.get(`/api/events/${futureEvent}?populate[problems]=true`);
      expect(ev.body.data.problems ?? []).toHaveLength(0);
      const list = await alice.api.get(
        `/api/problems?filters[event][documentId][$eq]=${futureEvent}`,
      );
      expect(list.body.data).toHaveLength(0);
      expect((await alice.api.get(`/api/problems/${futureProblem}`)).status).toBe(403);
      const attempt = await submitAndWait(alice.api, futureProblem, languageId, SOLUTIONS.sum);
      expect(attempt.createStatus).toBe(403);
    });
  });

  test('nobody but an API token can write contest data', async () => {
    const anon = await anonymous();
    for (const api of [anon, student.api]) {
      for (const [path, data] of [
        ['/api/events', { title: 'x' }],
        ['/api/problems', { title: 'x' }],
        ['/api/test-cases', { input: 'x', output: 'x' }],
        ['/api/executions', { passed: true }],
        ['/api/event-registrations', { event: eventId, user: mallory.documentId }],
      ] as const) {
        expect([401, 403], path).toContain((await api.post(path, { data })).status);
      }
      for (const path of [
        `/api/events/${eventId}`,
        `/api/problems/${problemId}`,
        `/api/submissions/${studentSubmissionId}`,
      ]) {
        expect([401, 403], path).toContain((await api.put(path, { data: {} })).status);
        expect([401, 403], path).toContain((await api.del(path)).status);
      }
    }
  });

  test('query parameters cannot widen a response or probe protected fields', async () => {
    for (const path of [
      '/api/test-cases?fields[0]=input&fields[1]=output',
      `/api/problems/${problemId}?populate[testCases][fields][0]=output`,
      `/api/executions?filters[submission][documentId][$eq]=${studentSubmissionId}&populate[testCase][populate][problem][populate][testCases]=true`,
      `/api/submissions/${studentSubmissionId}?populate[problem][populate][testCases]=true`,
    ]) {
      const res = await student.api.get(path);
      expect(res.status, path).toBe(200);
      expect(res.text, path).not.toContain('100 200');
      expect(res.text, path).not.toContain('10 20');
    }
    for (const path of [
      '/api/test-cases?filters[output][$startsWith]=3',
      '/api/problems?filters[testCases][output][$startsWith]=3',
      '/api/submissions?filters[user][email][$startsWith]=a',
      '/api/test-cases?sort=output',
    ]) {
      expect((await student.api.get(path)).status, path).toBe(400);
    }
  });

  test('a user cannot change their own role', async () => {
    const res = await alice.api.put(`/api/users/${alice.id}`, { username: 'alice', role: 2 });
    expect(res.status).toBe(200);
    // Still allowed what only the authenticated role may do
    expect((await alice.api.get('/api/submissions')).status).toBe(200);
  });

  test('training problems carry no judge-side sources', async () => {
    const res = await student.api.get('/api/training');
    expect(res.status).toBe(200);
    for (const p of res.body) {
      expect(p.interactorSource ?? null).toBeNull();
      expect(p.checkerSource ?? null).toBeNull();
    }
  });

  test.describe('personal data in shared responses', () => {
    const noPersonalData = (text: string) => {
      expect(text).not.toMatch(/@colosseum\.local/);
      expect(text).not.toMatch(/"email"/);
    };

    test('event leaderboard exposes no emails and only whitelisted user fields', async () => {
      const res = await alice.api.get(`/api/events/${eventId}/leaderboard`);
      expect(res.status).toBe(200);
      noPersonalData(res.text);
      const rows = res.body.leaderboard ?? res.body.rows ?? [];
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(Object.keys(row.user).sort()).toEqual(['displayName', 'documentId', 'username']);
      }
    });

    test('training leaderboard, questions and registrations expose no emails', async () => {
      for (const path of [
        '/api/events/training-leaderboard',
        `/api/events/${eventId}/questions`,
        `/api/event-registrations?populate=user`,
        '/api/submissions?populate=user',
      ]) {
        const res = await alice.api.get(path);
        expect(res.status, path).toBe(200);
        // Own account details may appear in own records; other users' must not
        expect(res.text.replace(/alice@colosseum\.local/g, ''), path).not.toMatch(
          /@colosseum\.local/,
        );
      }
    });

    test('registrations list only the caller’s own registrations', async () => {
      const res = await alice.api.get(
        '/api/event-registrations?populate=user&pagination[pageSize]=100',
      );
      for (const row of res.body.data) {
        expect(row.user?.documentId ?? alice.documentId).toBe(alice.documentId);
      }
    });
  });

  test('unauthenticated login attempt with a wrong password is refused', async () => {
    const anon = await anonymous();
    const res = await anon.post('/api/auth/local', {
      identifier: USERS.alice.email,
      password: 'wrong',
    });
    expect(res.status).toBe(400);
  });

  test('the API base answers', async () => {
    const res = await (await anonymous()).get('/api/events');
    expect([401, 403]).toContain(res.status);
    expect(STRAPI).toContain('http');
  });
});
