import { test, expect, type Page } from '@playwright/test';
import { createAdminSession, loginUser } from '../../helpers/api';
import { login } from '../../helpers/browser';
import { DAY, SOLUTIONS, SUM_TESTS, World } from '../../helpers/world';

const setEditorCode = async (page: Page, code: string) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.monaco-editor').first().click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.evaluate((c) => navigator.clipboard.writeText(c), code);
  await page.keyboard.press('Control+V');
  // Pasting takes a moment: a shortcut pressed before it is done would act on an empty editor
  await expect(page.locator('.monaco-editor .view-lines').first()).toContainText(code.slice(0, 12));
};

const hasLanguageServer = (language: string) =>
  new Promise<boolean>((resolve) => {
    const headers = { Origin: 'http://localhost:1338' };
    const socket = new WebSocket(`ws://127.0.0.1:3030/?language=${language}`, { headers } as any);
    socket.onopen = () => (socket.close(), resolve(true));
    socket.onerror = () => resolve(false);
  });

test.describe('participant experience in the browser', () => {
  let world: World;
  let dispose: () => Promise<void>;
  let eventId: string, problemId: string;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    const languageId = await world.language();
    eventId = await world.liveEvent('ui', languageId);
    problemId = await world.problem({
      title: 'Sum (ui e2e)',
      eventId,
      tests: SUM_TESTS.map((t) => ({ ...t, group: ' sums ' })),
      description: '# Sum (ui e2e)\n\nAdd the two numbers. SECRET-STATEMENT-MARKER',
      maxCpuTime: 1.5, // the memory limit is the one of the language
    });
    await world.register('student', eventId);
    await world.register('alice', eventId);
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  test('student solves a problem: run, results, only the sample test is shown', async ({
    page,
  }) => {
    await login(page, 'student');

    await page.goto(`/event/${eventId}`);
    await expect(page.getByText('LIVE')).toBeVisible();
    await page.getByText('Sum (ui e2e)').first().click();
    await expect(page).toHaveURL(new RegExp(`/compete/${problemId}`));
    await expect(page.getByText('SECRET-STATEMENT-MARKER')).toBeVisible();
    await expect(page.getByText('Time limit: 1.5s')).toBeVisible();
    await expect(page.getByText('Memory limit: 256MB')).toBeVisible();
    await expect(page.getByText('only give points if all of them pass')).toBeVisible();

    await page.getByRole('tab', { name: /^Tests/ }).click();
    await expect(page.getByText('Test 1 · Group sums')).toBeVisible();
    await expect(page.getByText('1 2', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Test 2')).toHaveCount(0); // hidden and locked tests are not listed
    await expect(page.getByText('10 20')).toHaveCount(0);
    await expect(page.getByText('100 200')).toHaveCount(0);

    await setEditorCode(page, SOLUTIONS.sum);
    await page.getByRole('button', { name: /^Run$/ }).click();
    await page.getByRole('tab', { name: /^Results/ }).click();
    // visible + hidden test (the locked one is never counted for the participant)
    await expect(page.getByText('2/2').first()).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText('Hidden Test 2 · Group sums')).toBeVisible();
  });

  test('a failing solution shows failures without exposing hidden inputs', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await setEditorCode(page, SOLUTIONS.hardcodedSample);
    await page.getByRole('button', { name: /^Run$/ }).click();
    await page.getByRole('tab', { name: /^Results/ }).click();
    await expect(page.getByText('1/2').first()).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText('10 20')).toHaveCount(0);
  });

  test('Ctrl+Enter submits what is in the editor now', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await setEditorCode(page, SOLUTIONS.sum);
    const request = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/submissions'),
    );
    await page.keyboard.press('Control+Enter');
    // A complete program is submitted as written, without a second main() around it
    expect((await request).postDataJSON().data.code).toBe(SOLUTIONS.sum);
  });

  test('the keyboard can leave the editor, and submitted code is highlighted', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await setEditorCode(page, SOLUTIONS.sum);
    const editor = page.locator('.monaco-editor').first();
    const hasFocus = () => editor.evaluate((element) => element.contains(document.activeElement));
    await expect(page.getByText('Ctrl+M, Tab to leave')).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await hasFocus()).toBe(true);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+m');
    await page.keyboard.press('Tab');
    expect(await hasFocus()).toBe(false);

    await page.getByRole('button', { name: /^Run$/ }).click();
    await page.getByRole('tab', { name: /^Results/ }).click();
    const code = page.locator('code.hljs').first();
    await expect(code).toContainText('#include <iostream>');
    await expect(code.locator('.hljs-type, .hljs-keyword').first()).toBeVisible();
  });

  test('a solve function gets its main() even when a string mentions one', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    const code = 'string solve(string input) { return "main("; }\n';
    await setEditorCode(page, code);
    const request = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/submissions'),
    );
    await page.keyboard.press('Control+Enter');
    const submitted = (await request).postDataJSON().data.code;
    expect(submitted).toContain(code.trim());
    expect(submitted).toContain('int main()');
  });

  test('another participant sees none of those submissions', async ({ page }) => {
    await login(page, 'alice');
    await page.goto(`/compete/${problemId}`);
    await page.getByRole('tab', { name: /^Results/ }).click();
    await expect(page.getByText('No submissions yet')).toBeVisible();
  });

  test('the leaderboard shows participants by username and never an email', async ({ page }) => {
    await login(page, 'alice');
    await page.goto(`/event/${eventId}`);
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(page.getByRole('columnheader', { name: 'Participant' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'student', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'alice', exact: true })).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain('student@colosseum.local');
    expect(html).not.toContain('bob@colosseum.local');
  });

  test('an unregistered user does not get the problem statement', async ({ page }) => {
    await login(page, 'mallory');
    await page.goto(`/compete/${problemId}`);
    await expect(page.getByText(/You must be registered for this event/)).toBeVisible();
    await expect(page.getByText('SECRET-STATEMENT-MARKER')).toHaveCount(0);
  });

  test.describe('help while typing', () => {
    const markers = (page: Page) => page.locator('.monaco-editor .squiggly-error');
    const ready = (page: Page) =>
      expect(page.getByRole('button', { name: 'Code help' })).toHaveAttribute(
        'title',
        /^Suggestions/,
        { timeout: 30_000 },
      );

    test.beforeEach(async () => {
      test.skip(!(await hasLanguageServer('cpp')), 'lsp-proxy is not running on :3030');
    });

    test('C++ gets errors and suggestions, by the rules of the judge', async ({ page }) => {
      await login(page, 'student');
      await page.goto(`/compete/${problemId}`);
      // C++20, which the judge compiles
      await setEditorCode(
        page,
        '// Збир на два броја\n#include <bits/stdc++.h>\nusing namespace std;\nint main() { vector<int> v; ranges::sort(v); return збир; }\n',
      );
      await ready(page);
      await expect(markers(page)).toHaveCount(1, { timeout: 20_000 });
      await setEditorCode(page, '#include <vector>\nint main() { std::vec');
      await page.keyboard.press('Control+Space');
      await expect(page.locator('.suggest-widget').getByText('vector').first()).toBeVisible({
        timeout: 20_000,
      });
    });

    test('Python knows the code around the solution', async ({ page }) => {
      test.skip(!(await hasLanguageServer('python')), 'lsp-proxy has no Python (see LANGUAGES)');
      const python = await world.language({
        name: 'Python (e2e)',
        codeName: 'python',
        entrypoint: 'main.py',
      });
      const id = await world.problem({
        title: 'Hidden code',
        eventId,
        languages: [python],
        tests: [{ input: '{"a": 1, "b": 2}', output: '3' }],
      });
      await login(page, 'student');
      await page.goto(`/compete/${id}`);
      // json is imported in the part participants do not see
      await setEditorCode(page, 'def solve(a, b):\n    json.dumps(a)\n    return nothing\n');
      await ready(page);
      await expect(page.locator('.monaco-editor .squiggly-warning')).toHaveCount(1, {
        timeout: 20_000,
      });
      const name = await page.getByText('nothing', { exact: false }).last().boundingBox();
      const line = await page.locator('.monaco-editor .squiggly-warning').boundingBox();
      expect(Math.abs((name?.y ?? 0) - (line?.y ?? 100))).toBeLessThan(10);

      await setEditorCode(page, 'def solve(a, b):\n    v = [a, b]\n    v');
      await page.keyboard.press('End');
      await page.keyboard.type('.');
      await expect(page.locator('.suggest-widget').getByText('append').first()).toBeVisible({
        timeout: 20_000,
      });
    });
  });

  test('a finished run is announced, without loading all submissions again', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await setEditorCode(page, SOLUTIONS.sum);
    const lists: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/submissions?')) lists.push(request.url());
    });
    // The first look at the new submission fails: it is queued, so that is not a failed submission
    let failed = false;
    await page.route(/\/api\/submissions\/\w+$/, (route) => {
      if (failed) return route.fallback();
      failed = true;
      return route.abort();
    });
    await page.getByRole('button', { name: /^Run$/ }).click();
    await expect(page.getByText('Execution Complete', { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.getByText('2/2 test cases passed', { exact: true })).toBeVisible();
    await expect(page.getByText('Submission failed', { exact: true })).toHaveCount(0);
    expect(failed).toBe(true);
    expect(lists).toEqual([]);
    await expect(page.getByText(/^Score: 100 \/ 100 pts$/).first()).toBeVisible();
  });

  test('a contest problem shows its event and leads back to it', async ({ page }) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await page.getByRole('link', { name: /E2E ui/ }).click({ timeout: 15_000 });
    await expect(page).toHaveURL(new RegExp(`/event/${eventId}$`));
  });

  test('only the languages of the event can be chosen', async ({ page }) => {
    await world.language({ name: 'Not in this event (e2e)' });
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await page.getByRole('combobox').click();
    await expect(page.getByRole('option')).toHaveText(['C++ (e2e)']);
  });

  test('code in a language that is not allowed any more is not opened', async ({ page }) => {
    const tests = [{ input: '1 2', output: '3' }];
    const id = await world.problem({ title: 'Changed languages', eventId, tests });
    const student = await loginUser('student');
    const cpp = (await student.api.get(`/api/problems/${id}`)).body.data.supportedLanguages[0];
    const old = await student.api.post('/api/submissions', {
      data: { problem: id, code: '// my old code', language: cpp.documentId },
    });
    expect(old.status).toBe(200);
    const python = await world.language({
      name: 'Only Python (e2e)',
      codeName: 'python',
      entrypoint: 'main.py',
    });
    await world.admin.put(`/api/problems/${id}?status=published`, {
      data: { supportedLanguages: [python] },
    });

    await login(page, 'student');
    await page.goto(`/compete/${id}`);
    await expect(page.getByRole('combobox')).toHaveText('Only Python (e2e)');
    const editor = page.locator('.monaco-editor .view-lines').first();
    await expect(editor).toContainText('solve');
    await expect(editor).not.toContainText('my old code');
  });

  test('the next problem opens after one that failed to load', async ({ page }) => {
    await login(page, 'student');
    await page.goto('/compete/doesnotexist');
    await expect(page.getByText(/failed|error|not found/i).first()).toBeVisible();
    // Navigation inside the app, without a page load
    await page.evaluate((path) => {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, `/compete/${problemId}`);
    await expect(page.getByText('SECRET-STATEMENT-MARKER')).toBeVisible();
  });

  test('on a phone, Run is on the screen and the statement has the full width', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await expect(page.getByRole('button', { name: /^Run$/ })).toBeInViewport({ ratio: 1 });
    const statement = await page.getByRole('tabpanel').first().boundingBox();
    expect(statement?.width).toBeGreaterThan(280);
  });

  test('the contest list has every event, not only the first 25', async ({ page }) => {
    await Promise.all(
      Array.from({ length: 26 }, (_, i) =>
        world.event({ title: `list ${i}`, start: Date.now() + DAY, end: Date.now() + 2 * DAY }),
      ),
    );
    await world.event({ title: 'newest', start: Date.now() + DAY, end: Date.now() + 2 * DAY });
    await login(page, 'student');
    await page.getByRole('tab', { name: /^Upcoming/ }).click();
    await expect(page.getByText(/E2E newest/)).toBeVisible();
  });
});
