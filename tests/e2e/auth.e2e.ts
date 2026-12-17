import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

test('creates an account, signs out, and signs back in', async ({ page }) => {
	const testUser = testUserFactory.build();

	await page.goto('/signup');
	await page.getByLabel('Name').fill(testUser.name);
	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: 'Good things, kept close.' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Library' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByText(testUser.email)).toBeVisible();

	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/signin');
	await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();

	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill('not-the-right-password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toContainText('did not work');

	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Sign in' }).click();

	await expect(page).toHaveURL('/');
	await expect(page.getByText(testUser.name)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Library' })).toBeVisible();
});
