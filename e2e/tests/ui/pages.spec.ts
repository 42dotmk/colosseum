import { test, expect, type Page } from '@playwright/test';
import { createAdminSession, loginUser, USERS } from '../../helpers/api';
import { login } from '../../helpers/browser';
import { DAY, HOUR, SOLUTIONS, submitAndWait, SUM_TESTS, World } from '../../helpers/world';

test.describe('pages and forms in the browser', () => {
  test.setTimeout(90_000);
  let world: World;
  let dispose: () => Promise<void>;
  let eventId: string, problemId: string, cpp: string;

  test.beforeAll(async () => {
    const admin = await createAdminSession();
    dispose = admin.dispose;
    world = new World(admin.api);
    cpp = await world.language();
    const python = await world.language({
      name: 'Python (e2e)',
      codeName: 'python',
      entrypoint: 'main.py',
    });
    const javascript = await world.language({
      name: 'JavaScript (e2e)',
      codeName: 'nodejs',
      entrypoint: 'main.js',
    });
    eventId = await world.liveEvent('pages', cpp);
    await world.admin.put(`/api/events/${eventId}?status=published`, {
      data: { supportedLanguages: [cpp, python, javascript] },
    });
    problemId = await world.problem({ title: 'Sum (pages e2e)', eventId, tests: SUM_TESTS });
    await world.register('student', eventId);
  });

  test.afterAll(async () => {
    await world.dispose();
    await dispose();
  });

  const lines = (page: Page) => page.locator('.monaco-editor .view-lines').first();

  const openEditor = async (page: Page) => {
    await login(page, 'student');
    await page.goto(`/compete/${problemId}`);
    await expect(lines(page)).toContainText('solve', { timeout: 30_000 });
  };

  const typeAndReset = async (page: Page) => {
    await page.locator('.monaco-editor').first().click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('MYCODE');
    await expect(lines(page)).toHaveText('MYCODE');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(lines(page)).toContainText('solve');
  };

  const fakeTraining = (page: Page, problems: object[]) =>
    page.route('**/api/training', (route) => route.fulfill({ json: problems }));

  test('JavaScript gets suggestions from the editor itself', async ({ page }) => {
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
    await openEditor(page);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'JavaScript (e2e)' }).click();
    await expect(lines(page)).toContainText('function solve');
    await page.locator('.monaco-editor').first().click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('[1].flatM');
    await page.keyboard.press('Control+Space');
    await expect(page.locator('.suggest-widget').getByText('flatMap').first()).toBeVisible();
  });

  test('undo of a reset brings the code back, also after typing', async ({ page }) => {
    await openEditor(page);
    await typeAndReset(page);
    await page.locator('.monaco-editor').first().click();
    await page.keyboard.type('zz');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(lines(page)).toHaveText('MYCODE');
  });

  test('undo of a reset is gone after switching the language', async ({ page }) => {
    await openEditor(page);
    await typeAndReset(page);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Python (e2e)' }).click();
    await expect(lines(page)).toContainText('def');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  });

  test('the editor works without help, which can stay turned off', async ({ page }) => {
    await page.routeWebSocket(/:3030|\/lsp\?/, (ws) => ws.close());
    await openEditor(page);
    const toggle = page.getByRole('button', { name: /code help/i });
    await expect(toggle).toHaveText('Code help');
    await page.locator('.monaco-editor').first().click();
    await expect(toggle).toHaveText('No code help');
    await typeAndReset(page);
    await toggle.click();
    await expect(toggle).toHaveText('Code help off');
    await page.reload();
    await expect(toggle).toHaveText('Code help off', { timeout: 15_000 });
  });

  test('signing out during a password change does not sign in again', async ({ page }) => {
    await login(page, 'student');
    await page.goto('/profile');
    let respond = () => {};
    const signedOut = new Promise<void>((resolve) => (respond = resolve));
    await page.route('**/auth/change-password', async (route) => {
      await signedOut;
      await route.fulfill({ json: { jwt: 'late', user: { id: 1, username: 'student' } } });
    });
    await page.getByLabel('Current password', { exact: true }).fill(USERS.student.password);
    await page.getByLabel('New password', { exact: true }).fill('Another123!');
    await page.getByLabel('Confirm new password', { exact: true }).fill('Another123!');
    await page.getByRole('button', { name: 'Update password' }).click();
    await page.getByRole('button', { name: 'Account menu for student' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    const response = page.waitForResponse('**/auth/change-password');
    respond();
    await response;
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => localStorage.getItem('jwt'))).toBeNull();
  });

  test('a profile picture is there after signing in again', async ({ page }) => {
    const picture = 'https://pictures.example.test/me.svg';
    await page.route(picture, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
      }),
    );
    const save = async (value: string) => {
      await page.goto('/profile');
      await page.getByLabel('Avatar URL').fill(value);
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(
        page.getByText('Your profile changes were saved.', { exact: true }),
      ).toBeVisible();
    };
    const shown = page.getByRole('button', { name: /^Account menu/ }).locator('img');

    await login(page, 'student');
    await save(picture);
    try {
      await page.evaluate(() => localStorage.clear());
      await login(page, 'student');
      await expect(shown).toHaveAttribute('src', picture);
    } finally {
      await save('');
    }
    await expect(shown).toHaveCount(0);

    // Set on another device: saving something else here must keep it
    await page.goto('/profile');
    const other = await loginUser('student');
    const setElsewhere = (username: string, avatarUrl: string) =>
      other.api.put(`/api/users/${other.id}`, { username, avatarUrl });
    const changed = { username: `renamed${Date.now()}`, avatarUrl: picture };
    expect((await setElsewhere(changed.username, picture)).status).toBe(200);
    try {
      for (let i = 0; i < 2; i++) {
        const saved = page.waitForResponse(
          (response) => response.request().method() === 'PUT' && response.url().includes('/users/'),
        );
        await page.getByRole('button', { name: 'Save changes' }).click();
        expect(await (await saved).json()).toMatchObject(changed);
        await expect(page.getByLabel('Avatar URL')).toHaveValue(picture);
        await expect(page.getByLabel('Username')).toHaveValue(changed.username);
      }
    } finally {
      await setElsewhere('student', '');
    }
  });

  test('a profile saved before switching accounts does not show up in the other one', async ({
    page,
  }) => {
    await login(page, 'student');
    await page.goto('/profile');
    let respond = () => {};
    const signedOut = new Promise<void>((resolve) => (respond = resolve));
    await page.route('**/api/users/*', async (route) => {
      await signedOut;
      await route.fulfill({ json: { username: 'late', avatarUrl: null } });
    });
    await page.getByRole('button', { name: 'Save changes' }).click();
    // Another account signs in, for example in a second tab
    await page.evaluate(() => localStorage.setItem('jwt', 'other'));
    const response = page.waitForResponse('**/api/users/*');
    respond();
    await response;
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem('user'))).not.toContain('late');
  });

  test('a new user can register and change the password', async ({ page }) => {
    const name = `e2e${Date.now()}`;
    await page.goto('/register');
    const inputs = page.locator('form input');
    for (const [i, value] of [name, `${name}@example.test`, 'First123!', 'First123!'].entries()) {
      await inputs.nth(i).fill(value);
    }
    await inputs.nth(3).press('Enter');
    await page.waitForURL((url) => url.pathname === '/');
    try {
      await page.goto('/profile');
      await page.getByLabel('Current password', { exact: true }).fill('First123!');
      await page.getByLabel('New password', { exact: true }).fill('Second123!');
      await page.getByLabel('Confirm new password', { exact: true }).fill('Different123!');
      await page.getByRole('button', { name: 'Update password' }).click();
      await expect(page.getByRole('alert')).toHaveText(
        'New password and confirmation do not match.',
      );
      await page.getByLabel('Confirm new password', { exact: true }).fill('Second123!');
      await page.getByRole('button', { name: 'Update password' }).click();
      await expect(page.getByText('Your password was changed.', { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: `Account menu for ${name}` })).toBeVisible();
    } finally {
      const id = await page.evaluate(
        () => (JSON.parse(localStorage.getItem('user') ?? '{}') as { id?: number }).id,
      );
      await world.admin.del(`/api/users/${id}`);
    }
  });

  test('the leaderboard recovers after an error', async ({ page }) => {
    await login(page, 'student');
    let fail = true;
    await page.route(`**/events/${eventId}/leaderboard`, (route) =>
      fail ? route.fulfill({ status: 500, json: {} }) : route.continue(),
    );
    await page.goto(`/event/${eventId}`);
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(page.getByText('Failed to load leaderboard')).toBeVisible();
    fail = false;
    await page.getByRole('tab', { name: 'Problems' }).click();
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(page.getByRole('cell', { name: 'student', exact: true })).toBeVisible();
    await expect(page.getByText('Failed to load leaderboard')).toHaveCount(0);
  });

  test('a page that cannot be loaded shows a message and keeps the navigation', async ({
    page,
  }) => {
    await login(page, 'student');
    await page.route(/\/TrainingPage[^/]*\.(tsx|js)/, (route) => route.abort());
    await page.getByRole('link', { name: 'Training' }).click();
    await expect(page.getByText('This page could not be shown')).toBeVisible();
    await page.getByRole('link', { name: 'Tutorials' }).click();
    await expect(page.getByRole('heading', { name: 'Tutorials' })).toBeVisible();
  });

  test('training search works when a problem has no title', async ({ page }) => {
    await fakeTraining(page, [
      { documentId: 'a', title: null, eventId: 'e', eventTitle: null, points: 1 },
      { documentId: 'b', title: 'Findable', eventId: 'e', eventTitle: 'Event', points: 1 },
    ]);
    await login(page, 'student');
    await page.goto('/training');
    await page.getByLabel('Search training problems').fill('find');
    await expect(page.getByRole('link', { name: 'Findable' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Untitled problem' })).toHaveCount(0);
  });

  test('training counts the problems that were solved once', async ({ page }) => {
    const problem = { eventId: 'e', eventTitle: 'Event', points: 10 };
    await fakeTraining(page, [
      {
        ...problem,
        documentId: 'a',
        title: 'A',
        bestSubmission: { score: 10, maxScore: 10 },
        solved: true,
      },
      { ...problem, documentId: 'b', title: 'B', bestSubmission: { score: 5, maxScore: 10 } },
      { ...problem, documentId: 'c', title: 'C', bestSubmission: null },
      {
        ...problem,
        documentId: 'd',
        title: 'D',
        points: 0,
        bestSubmission: { score: 0, maxScore: 0 },
        solved: true,
      },
    ]);
    await login(page, 'student');
    await page.goto('/training');
    await expect(page.getByText('2 / 4', { exact: true })).toBeVisible();
    await expect(page.getByRole('row', { name: /^B/ })).toContainText('Partial score');
    await expect(page.getByRole('button', { name: 'easy' })).toHaveCount(0);
  });

  test('a contest that starts while the list is open gets its problems', async ({ page }) => {
    const start = Date.now() + HOUR;
    let requests = 0;
    await page.clock.install();
    await page.route('**/api/events?*', (route) => {
      requests += 1;
      return route.fulfill({
        json: {
          data: [
            {
              documentId: 'soon',
              title: 'Starts soon',
              start: new Date(start).toISOString(),
              end: new Date(start + HOUR).toISOString(),
              problems: requests > before ? [{}, {}] : [],
            },
          ],
        },
      });
    });
    let before = Infinity;
    await login(page, 'student');
    await expect(page.getByText('Problems unlock at start').first()).toBeVisible();
    before = requests;
    await page.clock.fastForward(HOUR + 60_000);
    await expect(page.getByText('Live now')).toBeVisible();
    await expect(page.getByText(/^2\s*problems$/).first()).toBeVisible();
  });

  test('an open contest page follows the start and the end of the contest', async ({ page }) => {
    const start = Date.now() + HOUR;
    let now = Date.now();
    let requests = 0;
    await page.clock.install();
    await page.route('**/api/events/soon?*', (route) => {
      requests++;
      // The clock of the server is half a minute behind the one of the browser
      const started = now - 30_000 >= start;
      const ended = now - 30_000 >= start + HOUR;
      return route.fulfill({
        json: {
          data: {
            documentId: 'soon',
            title: 'Starts soon',
            start: new Date(start).toISOString(),
            end: new Date(start + HOUR).toISOString(),
            started,
            ended,
            problems: started
              ? [
                  {
                    documentId: 'p',
                    title: 'First',
                    points: 10,
                    bestSubmission: { score: ended ? 4 : 10, maxScore: 10 },
                  },
                ]
              : [],
          },
        },
      });
    });
    await page.route('**/api/events/soon/registration-status', (route) =>
      route.fulfill({ json: { isRegistered: true } }),
    );
    const wait = async (ms: number) => {
      now += ms;
      await page.clock.runFor(ms);
    };

    await login(page, 'student');
    await page.goto('/event/soon');
    await expect(page.getByText('Problems will be revealed when the contest starts')).toBeVisible();
    now = Date.now();
    await page.clock.fastForward(HOUR);
    now += HOUR;
    await wait(20_000);
    await expect(page.getByText('LIVE', { exact: true })).toBeVisible();
    await wait(40_000);
    await expect(page.getByRole('link', { name: 'First' })).toHaveAttribute('href', '/compete/p');
    const duringContest = requests;
    await wait(60_000);
    expect(requests).toBe(duringContest);
    await page.clock.fastForward(HOUR - 60_000);
    now += HOUR - 60_000;
    await wait(10_000);
    await expect(page.getByText('Ended', { exact: true })).toBeVisible();
    await wait(40_000);
    // The final score, with the hidden tests
    await expect(page.getByText('4 / 10')).toBeVisible();
    await expect(page.getByRole('link', { name: 'First' })).toHaveAttribute('href', /mode=view/);
  });

  test('a problem shows the best submission, not the last one', async ({ page }) => {
    const event = await world.liveEvent('best', cpp);
    const problem = await world.problem({ title: 'Best (e2e)', eventId: event, tests: SUM_TESTS });
    await world.register('student', event);
    const { api } = await loginUser('student');
    await submitAndWait(api, problem, cpp, SOLUTIONS.sum);
    await submitAndWait(api, problem, cpp, 'int main(){}');

    await login(page, 'student');
    await page.goto(`/event/${event}`);
    const row = page.getByRole('row', { name: /Best \(e2e\)/ });
    await expect(row).toContainText('100 / 100');
    await expect(row).toContainText('Solved');
  });

  test('a submission that never reached the judge says so and can be judged', async ({ page }) => {
    const problem = await world.problem({ title: 'Lost (e2e)', eventId, tests: SUM_TESTS });
    const { api } = await loginUser('student');
    await api.post('/api/submissions', {
      data: { problem, language: cpp, code: SOLUTIONS.sum },
    });

    await login(page, 'student');
    await page.goto(`/compete/${problem}`);
    await page.getByRole('tab', { name: /Results/ }).click();
    await expect(page.getByText('Not judged')).toBeVisible();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Score: 100 / 100 pts')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Not judged')).toHaveCount(0);
  });

  test('signing in leads back to the page, also after the session expired', async ({ page }) => {
    const signIn = async () => {
      await expect(page).toHaveURL(/\/login$/);
      await page.locator('input').nth(0).fill(USERS.student.email);
      await page.locator('input[type=password]').fill(USERS.student.password);
      await page.getByRole('button', { name: /sign in/i }).click();
      await expect(page).toHaveURL(new RegExp(`/event/${eventId}$`));
    };
    await page.goto(`/event/${eventId}`);
    await signIn();

    await page.evaluate(() => localStorage.setItem('jwt', 'expired'));
    await page.reload();
    await expect(page.getByText('Session expired', { exact: true })).toBeVisible();
    await signIn();
  });

  test('a question that is being written survives a look at another tab, and new answers appear', async ({
    page,
  }) => {
    let answers = 0;
    await page.clock.install();
    await page.route(`**/api/events/${eventId}/questions`, (route) =>
      route.fulfill({
        json: {
          data: answers ? [{ documentId: 'q', question: 'Is it?', answer: 'It is.' }] : [],
        },
      }),
    );
    await login(page, 'student');
    await page.goto(`/event/${eventId}`);
    await page.getByRole('tab', { name: /Q&A/ }).click();
    await page.getByLabel('Ask organizers a question').fill('Half a ques');
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByLabel('Ask organizers a question')).toBeHidden();
    await page.getByRole('tab', { name: /Q&A/ }).click();
    await expect(page.getByLabel('Ask organizers a question')).toHaveValue('Half a ques');

    await expect(page.getByText('No answered questions yet.')).toBeVisible();
    answers = 1;
    await page.clock.runFor(31_000);
    await expect(page.getByText('It is.')).toBeVisible();
  });

  test('a failed registration check is not shown as missing registration', async ({ page }) => {
    let fail = true;
    await page.route('**/registration-status', (route) =>
      fail ? route.fulfill({ status: 500, json: {} }) : route.continue(),
    );
    await login(page, 'student');
    await page.goto(`/event/${eventId}`);
    await expect(page.getByText('Could not load registration status')).toBeVisible();
    await expect(page.getByText('Registration required')).toHaveCount(0);
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('table')).toBeVisible();
  });

  test('the timer does not cover the contest title on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, 'student');
    await page.goto(`/event/${eventId}`);
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const timer = await page.getByText('Time remaining').boundingBox();
    expect(timer!.y).toBeGreaterThanOrEqual(title!.y + title!.height);
  });

  test('after a contest, its problems show what was submitted and open for practice from a tutorial', async ({
    page,
  }) => {
    const ended = await world.liveEvent('over', cpp);
    const problem = await world.problem({ title: 'Over (e2e)', eventId: ended, tests: SUM_TESTS });
    await world.register('student', ended);
    const { api } = await loginUser('student');
    await submitAndWait(api, problem, cpp, SOLUTIONS.sum);
    await world.admin.put(`/api/events/${ended}?status=published`, {
      data: { end: new Date(Date.now() - 1000).toISOString() },
    });
    const tutorial = await world.tutorial('E2E tutorial', problem);
    const withoutEvent = await world.tutorial(
      'E2E tutorial without event',
      await world.problem({ title: 'Unassigned (e2e)' }),
    );

    await login(page, 'student');
    await page.goto(`/event/${ended}`);
    await page.getByRole('link', { name: 'Over (e2e)' }).click();
    await expect(page).toHaveURL(/mode=view/);
    await page.getByRole('tab', { name: /Results/ }).click();
    await expect(page.getByText('std::cout').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'View only' })).toBeDisabled();

    await page.goto(`/tutorials/${tutorial}`);
    await page.getByRole('link', { name: 'Related problem: Over (e2e)' }).click();
    await expect(page.getByText('Training mode:')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();

    await page.goto(`/tutorials/${withoutEvent}`);
    await expect(page.getByRole('heading', { name: 'E2E tutorial without event' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Related problem/ })).toHaveCount(0);
  });

  test('a tutorial does not tell about a problem that not everyone may see yet', async () => {
    const { api } = await loginUser('student');
    const eventId = await world.liveEvent('tutorial');
    const problem = await world.problem({ title: 'Secret (e2e)', eventId });
    const tutorial = await world.tutorial('E2E tutorial secret', problem);
    const relatedAfter = async (data: Record<string, string>) => {
      await world.admin.put(`/api/events/${eventId}?status=published`, { data });
      return (await api.get(`/api/tutorials/${tutorial}`)).body.data.relatedProblem?.title ?? null;
    };

    const inAnHour = new Date(Date.now() + HOUR).toISOString();
    const anHourAgo = new Date(Date.now() - HOUR).toISOString();
    expect(await relatedAfter({ registrationMode: 'open' })).toBe('Secret (e2e)');
    expect(await relatedAfter({ registrationMode: 'invite_only' })).toBeNull();
    expect(await relatedAfter({ start: inAnHour, registrationMode: 'open' })).toBeNull();
    expect(
      await relatedAfter({
        start: new Date(Date.now() - DAY).toISOString(),
        end: anHourAgo,
        registrationMode: 'invite_only',
      }),
    ).toBeNull();
    expect(await relatedAfter({ registrationMode: 'open' })).toBe('Secret (e2e)');
  });

  test('a contest shows when it ends, with the date once if it takes one day', async ({ page }) => {
    const year = new Date().getFullYear() + 1;
    const noon = new Date(year, 0, 15, 12).getTime();
    const oneDay = await world.event({ title: 'one day', start: noon, end: noon + 2 * HOUR });
    const long = await world.event({ title: 'long', start: noon, end: noon + 3 * DAY });

    await login(page, 'student');
    await page.goto(`/event/${oneDay}`);
    await expect(
      page.getByText(new RegExp(`^Jan 15, ${year}, 12:00\\s–\\s2:00\\sPM$`)),
    ).toBeVisible();
    await page.goto(`/event/${long}`);
    await expect(
      page.getByText(new RegExp(`^Jan 15, ${year}, 12:00\\sPM\\s–\\sJan 18, ${year}, 12:00\\sPM$`)),
    ).toBeVisible();
    await page.goto('/');
    await page.getByRole('tab', { name: /upcoming/i }).click();
    await expect(page.getByText(new RegExp(`^Jan 15\\s–\\s18, ${year}$`)).first()).toBeVisible();
  });
});
