import { expect, test } from './fixtures';

test('redirects a signed-out visitor from the library to sign-in', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveURL('/signin');
	await expect(page).toHaveTitle('Sign in to Packrat');
	await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Library' })).toHaveCount(0);
});

test('routes from sign-in to account creation', async ({ page }) => {
	await page.goto('/signin');
	await page.getByRole('link', { name: 'Create an account' }).click();

	await expect(page).toHaveURL('/signup');
	await expect(page).toHaveTitle('Create your Packrat account');
	await expect(page.getByRole('heading', { name: /Make room/ })).toBeVisible();
});
