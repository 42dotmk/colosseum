import { type Page } from '@playwright/test';
import { USERS, type UserName } from './api';

export const login = async (page: Page, name: UserName) => {
  await page.goto('/login');
  await page.locator('input').nth(0).fill(USERS[name].email);
  await page.locator('input[type=password]').fill(USERS[name].password);
  await page.getByRole('button', { name: /log ?in|sign ?in/i }).click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 20_000 });
};
