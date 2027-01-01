import { test, expect } from '@playwright/test';
import { ProblemRow, TestCaseRow, createAdminSession } from '../../helpers/api';
import { SUM_TESTS, World } from '../../helpers/world';

/**
 * Assigning problems to an event through `event.problems` clones them (isSnapshot) so later edits of the
 * original, or reuse of the original in another event, cannot change an event that is already running.
 */
test.describe('problem snapshots', () => {
  let world: World;
  let dispose: () => Promise<void>;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
  });

  test.afterAll(async () => {
    // Snapshots are created by the lifecycle, so they are not tracked by World: remove them explicitly
    const snaps = await world.admin.get(
      '/api/problems?filters[isSnapshot][$eq]=true&filters[title][$startsWith]=Snapshot e2e&populate[testCases]=true&pagination[pageSize]=100',
    );
    for (const p of snaps.body?.data ?? []) {
      for (const t of p.testCases ?? []) await world.admin.del(`/api/test-cases/${t.documentId}`);
      await world.admin.del(`/api/problems/${p.documentId}`);
    }
    await world.dispose();
    await dispose();
  });

  test('assigning a problem to an event creates an independent snapshot', async () => {
    const language = await world.language();
    const original = await world.problem({
      title: 'Snapshot e2e original',
      tests: SUM_TESTS.map((t) => ({ ...t, group: t.hidden ? 'hidden' : undefined })),
      maxCpuTime: 1.5,
      maxMemory: 64,
      languages: [language],
    });
    const eventId = await world.event({
      title: 'snapshot',
      start: Date.now() - 3600_000,
      end: Date.now() + 86_400_000,
    });

    const update = await world.admin.put(`/api/events/${eventId}`, {
      data: { problems: [original] },
    });
    expect(update.status).toBe(200);

    const forEvent = await world.admin.get(
      `/api/problems?filters[event][documentId][$eq]=${eventId}&populate[testCases]=true&populate[snapshotSource]=true&populate[supportedLanguages]=true`,
    );
    expect(forEvent.status, JSON.stringify(forEvent.body)).toBe(200);
    const problems = forEvent.body.data as ProblemRow[];
    expect(problems).toHaveLength(1);
    const snapshot = problems[0];

    expect(snapshot.documentId).not.toBe(original);
    expect(snapshot.isSnapshot).toBe(true);
    expect(snapshot.snapshotSource?.documentId).toBe(original);
    expect(snapshot.title).toBe('Snapshot e2e original');
    expect([snapshot.maxCpuTime, snapshot.maxMemory]).toEqual([1.5, 64]);
    expect(snapshot.supportedLanguages?.map((l) => l.documentId)).toEqual([language]);
    expect(snapshot.testCases).toHaveLength(SUM_TESTS.length);
    // test roles, weights and groups are copied as well
    const byInput = Object.fromEntries(snapshot.testCases.map((t: TestCaseRow) => [t.input, t]));
    expect(byInput['1 2\n'].hidden).toBe(false);
    expect(byInput['10 20\n'].hidden).toBe(true);
    expect(byInput['100 200\n'].locked).toBe(true);
    expect(byInput['100 200\n'].weight).toBe(3);
    expect(byInput['100 200\n'].group).toBe('hidden');
    expect(byInput['1 2\n'].group ?? null).toBeNull();

    // the original is released again (not attached to the event) and stays reusable
    const orig = await world.admin.get(`/api/problems/${original}?populate=event`);
    expect(orig.body.data.event ?? null).toBeNull();
    expect(orig.body.data.isSnapshot).not.toBe(true);

    // editing the original does not change the running event
    await world.admin.put(`/api/problems/${original}`, {
      data: { title: 'Snapshot e2e original (edited)', points: 999 },
    });
    const again = await world.admin.get(`/api/problems/${snapshot.documentId}`);
    expect(again.body.data.title).toBe('Snapshot e2e original');
    expect(again.body.data.points).not.toBe(999);
  });

  test('changes that are only saved as a draft are not copied', async () => {
    const original = await world.problem({
      title: 'Snapshot e2e draft',
      description: 'published',
      tests: SUM_TESTS,
    });
    await world.admin.put(`/api/problems/${original}?status=draft`, {
      data: { description: 'unfinished' },
    });
    const { data: testCases } = (
      await world.admin.get(`/api/test-cases?filters[problem][documentId][$eq]=${original}`)
    ).body as { data: { documentId: string }[] };
    await world.admin.put(`/api/test-cases/${testCases[0].documentId}?status=draft`, {
      data: { output: 'unfinished' },
    });
    const eventId = await world.event({
      title: 'snapshot-draft',
      start: Date.now() + 86_400_000,
      end: Date.now() + 2 * 86_400_000,
      problems: [original],
    });
    const copies = (
      await world.admin.get(
        `/api/problems?filters[event][documentId][$eq]=${eventId}&populate[testCases]=true`,
      )
    ).body.data as ProblemRow[];
    expect(copies).toHaveLength(1);
    expect(copies[0].description).toBe('published');
    expect(copies[0].testCases.map(({ output }) => output).sort()).toEqual(
      SUM_TESTS.map(({ output }) => output).sort(),
    );
    // The organizer's unfinished text is still there
    const draft = await world.admin.get(`/api/problems/${original}?status=draft`);
    expect(draft.body.data.description).toBe('unfinished');
  });

  test('the same original can back two events independently', async () => {
    const original = await world.problem({ title: 'Snapshot e2e shared', tests: SUM_TESTS });
    const first = await world.event({
      title: 'snapshot-a',
      start: Date.now() + 86_400_000,
      end: Date.now() + 2 * 86_400_000,
    });
    const second = await world.event({
      title: 'snapshot-b',
      start: Date.now() + 86_400_000,
      end: Date.now() + 2 * 86_400_000,
    });

    await world.admin.put(`/api/events/${first}`, { data: { problems: [original] } });
    await world.admin.put(`/api/events/${second}`, { data: { problems: [original] } });

    const a = (await world.admin.get(`/api/problems?filters[event][documentId][$eq]=${first}`)).body
      .data;
    const b = (await world.admin.get(`/api/problems?filters[event][documentId][$eq]=${second}`))
      .body.data;
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0].documentId).not.toBe(b[0].documentId);
    expect(a[0].isSnapshot && b[0].isSnapshot).toBe(true);
  });

  test('snapshots are not re-snapshotted when the event is saved again', async () => {
    const original = await world.problem({ title: 'Snapshot e2e stable', tests: SUM_TESTS });
    const eventId = await world.event({
      title: 'snapshot-stable',
      start: Date.now() + 86_400_000,
      end: Date.now() + 2 * 86_400_000,
    });
    await world.admin.put(`/api/events/${eventId}`, { data: { problems: [original] } });
    const firstId = (
      await world.admin.get(`/api/problems?filters[event][documentId][$eq]=${eventId}`)
    ).body.data[0].documentId;

    await world.admin.put(`/api/events/${eventId}`, { data: { problems: [firstId] } });
    const afterIds = (
      await world.admin.get(`/api/problems?filters[event][documentId][$eq]=${eventId}`)
    ).body.data.map((p: ProblemRow) => p.documentId);
    expect(afterIds).toEqual([firstId]);
  });

  const problemsOf = async (eventId: string) =>
    (await world.admin.get(`/api/events/${eventId}?populate=problems`)).body.data
      .problems as ProblemRow[];

  test('problems can be reordered without being copied', async () => {
    const linkedOnProblem = await world.liveEvent('order-a');
    const linkedOnEvent = await world.liveEvent('order-b');
    const originals: string[] = [];
    for (const name of ['A', 'B', 'C']) {
      await world.problem({
        title: `Snapshot e2e ${name}`,
        eventId: linkedOnProblem,
        tests: SUM_TESTS,
      });
      originals.push(await world.problem({ title: `Snapshot e2e ${name}`, tests: SUM_TESTS }));
    }
    await world.admin.put(`/api/events/${linkedOnEvent}?status=published`, {
      data: { problems: originals },
    });

    for (const eventId of [linkedOnProblem, linkedOnEvent]) {
      const before = (await problemsOf(eventId)).map((p) => p.documentId);
      expect(before).toHaveLength(3);

      // What dragging the last problem to the top sends
      const moved = { documentId: before[2], position: { before: before[0] } };
      const dragged = await world.admin.put(`/api/events/${eventId}?status=published`, {
        data: { problems: { connect: [moved] } },
      });
      expect(dragged.status).toBe(200);
      expect((await problemsOf(eventId)).map((p) => p.documentId)).toEqual([
        before[2],
        before[0],
        before[1],
      ]);

      await world.admin.put(`/api/events/${eventId}?status=published`, {
        data: { problems: before },
      });
      expect((await problemsOf(eventId)).map((p) => p.documentId)).toEqual(before);
    }
  });

  test('a new event does not take a problem away from the event it is in', async () => {
    const first = await world.liveEvent('owner');
    const problem = await world.problem({
      title: 'Snapshot e2e owned',
      eventId: first,
      tests: SUM_TESTS,
    });
    const second = await world.event({
      title: 'borrower',
      start: Date.now() + 86_400_000,
      end: Date.now() + 2 * 86_400_000,
      problems: [problem],
    });

    expect((await problemsOf(first)).map((p) => p.documentId)).toEqual([problem]);
    const copies = await problemsOf(second);
    expect(copies).toHaveLength(1);
    expect(copies[0].documentId).not.toBe(problem);
  });
});
