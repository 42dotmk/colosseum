import { test, expect } from '@playwright/test';
import { createAdminSession, loginUser } from '../../helpers/api';
import { execute } from '../../helpers/executioner';
import { SOLUTIONS, SUM_TESTS, World, submitAndWait } from '../../helpers/world';

test.describe('executioner on servers with different capabilities (docker)', () => {
  const asks = { maxCpuTime: 30, maxMemory: 4096 }; // a very generous request

  test('small server: a 2s / 128MB server stops a runaway loop at 2s', async () => {
    const r = await execute(SOLUTIONS.infiniteLoop, asks, {
      MAX_EXECUTION_TIME: '2',
      MEMORY_LIMIT_PER_EXECUTION: '128m',
    });
    expect(r.limitsLine).toContain('2s, 128MB');
    expect(r.stderr).toContain('Execution exceeded 2s');
    expect(r.wallMs).toBeLessThan(40_000);
  });

  test('small server: memory beyond the cap is refused', async () => {
    const r = await execute(SOLUTIONS.memoryHog, asks, {
      MAX_EXECUTION_TIME: '10',
      MEMORY_LIMIT_PER_EXECUTION: '128m',
    });
    expect(r.stderr).toContain('Memory limit exceeded (128MB)');
    expect(r.stdout).not.toContain('survived');
  });

  test('large server: the same program fits and finishes', async () => {
    const r = await execute(SOLUTIONS.memoryHog, asks, {
      MAX_EXECUTION_TIME: '10',
      MEMORY_LIMIT_PER_EXECUTION: '1G',
    });
    expect(r.limitsLine).toContain('10s, 1024MB');
    expect(r.stdout).toContain('survived');
  });

  test('a stricter request wins over a bigger server', async () => {
    const r = await execute(
      SOLUTIONS.infiniteLoop,
      { maxCpuTime: 1, maxMemory: 64 },
      { MAX_EXECUTION_TIME: '10', MEMORY_LIMIT_PER_EXECUTION: '1G' },
    );
    expect(r.limitsLine).toContain('1s, 64MB');
    expect(r.stderr).toContain('Execution exceeded 1s');
  });

  test('a normal program is not affected by tight limits', async () => {
    const r = await execute(
      SOLUTIONS.hardcodedSample,
      { maxCpuTime: 2, maxMemory: 32 },
      { MAX_EXECUTION_TIME: '2', MEMORY_LIMIT_PER_EXECUTION: '32m' },
    );
    expect(r.stdout.trim()).toBe('3');
    expect(r.stderr).toBe('');
  });
});

test.describe('limits through the whole platform', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let languageId: string, problemId: string;
  let student: Awaited<ReturnType<typeof loginUser>>;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    student = await loginUser('student');
    languageId = await world.language({ name: 'C++ 2s/64MB (e2e)', maxCpuTime: 2, maxMemory: 64 });
    const eventId = await world.liveEvent('limits', languageId);
    // a single visible test so the participant can see the runtime message
    problemId = await world.problem({ title: 'Limits (e2e)', eventId, tests: [SUM_TESTS[0]] });
    await world.register('student', eventId);
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  test('the time limit configured on the language is enforced', async () => {
    const r = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.infiniteLoop);
    expect(r.executions[0].passed).toBe(false);
    expect(r.executions[0].stderr).toContain('Execution exceeded 2s');
  });

  test('the memory limit configured on the language is enforced', async () => {
    const r = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.memoryHog);
    expect(r.executions[0].passed).toBe(false);
    expect(r.executions[0].stderr).toContain('Memory limit exceeded (64MB)');
  });

  test('a correct solution still passes under the limits', async () => {
    const r = await submitAndWait(student.api, problemId, languageId, SOLUTIONS.sum);
    expect(r.executions[0].passed).toBe(true);
  });
});
