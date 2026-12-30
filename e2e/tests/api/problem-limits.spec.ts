import { test, expect } from '@playwright/test';
import { createAdminSession, loginUser } from '../../helpers/api';
import { PROGRAMS } from '../../helpers/executioner';
import { World, submitAndWait } from '../../helpers/world';

type Session = Awaited<ReturnType<typeof loginUser>>;

/** The limits of a problem replace the defaults of the language, and hold for every test case on its own. */
test.describe('limits per problem', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let student: Session;
  let eventId: string, languageId: string;

  const OK = { input: '', output: 'ok' };

  const problem = (title: string, limits: { maxCpuTime?: number; maxMemory?: number }, tests = 1) =>
    world.problem({
      title: `Limits e2e ${title}`,
      eventId,
      tests: Array.from({ length: tests }, () => OK),
      ...limits,
    });
  const run = async (problemId: string, code: string) => {
    const result = await submitAndWait(student.api, problemId, languageId, code);
    return result.executions.map(({ passed, stderr }) => ({ passed, stderr }));
  };

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    student = await loginUser('student');
    languageId = await world.language({ maxCpuTime: 2, maxMemory: 128 });
    eventId = await world.liveEvent('limits', languageId);
    await world.register('student', eventId);
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  test('a problem can be stricter than the language', async () => {
    const strict = await problem('strict', { maxCpuTime: 0.5, maxMemory: 64 });
    const [slow] = await run(strict, PROGRAMS.busyFor(1200));
    expect(slow.passed).toBe(false);
    expect(slow.stderr).toContain('Execution exceeded 0.5s');
    const [large] = await run(strict, PROGRAMS.alloc(90));
    expect(large.passed).toBe(false);
    expect(large.stderr).toContain('Memory limit exceeded (64MB)');
  });

  test('a problem can allow more than the language', async () => {
    const generous = await problem('generous', { maxCpuTime: 6, maxMemory: 512 });
    expect(await run(generous, PROGRAMS.busyFor(3000))).toEqual([{ passed: true, stderr: '' }]);
    expect(await run(generous, PROGRAMS.alloc(200))).toEqual([{ passed: true, stderr: '' }]);
  });

  test('a limit that is not set comes from the language', async () => {
    const plain = await problem('plain', {});
    expect((await run(plain, PROGRAMS.busyFor(4000)))[0].stderr).toContain('Execution exceeded 2s');
    const onlyTime = await problem('only time', { maxCpuTime: 6 });
    expect((await run(onlyTime, PROGRAMS.alloc(200)))[0].stderr).toContain(
      'Memory limit exceeded (128MB)',
    );
  });

  test('the time of the test cases is not added up', async () => {
    const several = await problem('several tests', { maxCpuTime: 1.5 }, 4);
    const runs = await run(several, PROGRAMS.busyFor(700)); // 2.8s in total
    expect(runs).toEqual(Array.from({ length: 4 }, () => ({ passed: true, stderr: '' })));
  });

  test('participants see the limits, and impossible ones are refused', async () => {
    const id = await problem('visible', { maxCpuTime: 0.5, maxMemory: 64 });
    const { body } = await student.api.get(`/api/problems/${id}`);
    expect([body.data.maxCpuTime, body.data.maxMemory]).toEqual([0.5, 64]);
    for (const data of [{ maxCpuTime: 0 }, { maxCpuTime: -1 }, { maxMemory: 0 }]) {
      const refused = await world.admin.put(`/api/problems/${id}`, { data });
      expect(refused.status, JSON.stringify(data)).toBe(400);
    }
  });
});
