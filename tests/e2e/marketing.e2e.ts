import { expect, test } from '@playwright/test';

test('presents the product and routes visitors to account access', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle(/Packrat/);
	await expect(page.getByRole('heading', { name: /Keep the good things/ })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Start collecting' })).toHaveAttribute(
		'href',
		'/signup'
	);

	await page.getByRole('link', { name: /I already have an account/ }).click();
	await expect(page).toHaveURL(/\/signin$/);
	await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
});

test('redirects a signed-out visitor away from the library', async ({ page }) => {
	await page.goto('/app');
	await expect(page).toHaveURL(/\/signin$/);
});
