import { expect, test } from '@playwright/test';

test('creates an account, signs out, and signs back in', async ({ page }) => {
	const email = `collector-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
	const password = 'a-quiet-place-to-keep-things';

	await page.goto('/signup');
	await page.getByLabel('Name').fill('Ada Collector');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByRole('heading', { name: 'Good things, kept close.' })).toBeVisible();
	await expect(page.getByText(email)).toBeVisible();

	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);

	await page.goto('/signin');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('not-the-right-password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toContainText('did not work');

	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();

	await expect(page).toHaveURL(/\/app$/);
	await expect(page.getByText('Ada Collector')).toBeVisible();
});
