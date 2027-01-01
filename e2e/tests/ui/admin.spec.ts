import { test, expect } from '@playwright/test';
import { createAdminSession, loginUser, STRAPI, type ExecutionRow } from '../../helpers/api';
import { SOLUTIONS, submitAndWait, World } from '../../helpers/world';

test('an organizer corrects a test case and judges the submissions again', async ({ page }) => {
  const admin = await createAdminSession();
  const world = new World(admin.api);
  try {
    const languageId = await world.language();
    const eventId = await world.liveEvent('judge again', languageId);
    const tests = [{ input: '1 2\n', output: 'wrong\n' }];
    const problemId = await world.problem({ title: 'Judge again', eventId, tests });
    await world.register('student', eventId);
    const student = await loginUser('student');
    const { id, executions } = await submitAndWait(
      student.api,
      problemId,
      languageId,
      SOLUTIONS.sum,
    );
    expect(executions.map((e) => e.passed)).toEqual([false]);
    // Saved, but it never reached the judge
    const unsent = await student.api.post('/api/submissions', {
      data: { problem: problemId, code: SOLUTIONS.sum, language: languageId },
    });
    const ids = [id, unsent.body.data.documentId as string];

    const { body } = await admin.api.get(
      `/api/test-cases?filters[problem][documentId][$eq]=${problemId}`,
    );
    await admin.api.put(`/api/test-cases/${body.data[0].documentId}?status=published`, {
      data: { output: '3\n' },
    });
    expect((await student.api.post(`/rejudge/${problemId}`)).status).toBe(401);

    await page.goto(`${STRAPI}/admin`);
    await page.getByLabel('Email').fill(process.env.SEED_ADMIN_EMAIL ?? 'admin@colosseum.local');
    await page
      .getByLabel('Password', { exact: false })
      .first()
      .fill(process.env.SEED_ADMIN_PASSWORD ?? 'Admin12345!');
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page).not.toHaveURL(/login/);
    await page.goto(
      `${STRAPI}/admin/content-manager/collection-types/api::problem.problem/${problemId}`,
    );
    await page.getByRole('button', { name: 'More document actions' }).click();
    await page.getByRole('menuitem', { name: 'Judge submissions again' }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Submissions being judged again: 2')).toBeVisible();

    for (const submissionId of ids) {
      await expect
        .poll(async () => {
          const result = await student.api.get(
            `/api/executions?filters[submission][documentId][$eq]=${submissionId}`,
          );
          return result.body.data.map((e: ExecutionRow) => [e.processed, e.passed]);
        })
        .toEqual([[true, true]]);
    }
  } finally {
    await world.dispose();
    await admin.dispose();
  }
});
