import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

const corsHeaders = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'PUT, OPTIONS',
	'access-control-allow-headers': 'content-type'
};

async function signUp(page: Page) {
	const testUser = testUserFactory.build({ email: `library-${randomUUID()}@example.com` });

	await page.goto('/signup');
	await page.getByLabel('Name').fill(testUser.name);
	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL('/');
}

async function createPendingImages(page: Page, count: number) {
	const statuses = await page.evaluate(async (total) => {
		const results: number[] = [];
		for (let index = 0; index < total; index += 1) {
			const response = await fetch('/api/images', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					filename: `save-${index}.png`,
					contentType: 'image/png',
					byteSize: 10,
					uploadKey: crypto.randomUUID()
				})
			});
			results.push(response.status);
		}
		return results;
	}, count);

	expect(statuses).toHaveLength(count);
	expect(statuses.every((status) => status === 201)).toBe(true);
}

test('a new user sees the empty library and upload call to action', async ({ page }) => {
	await signUp(page);

	await expect(
		page.getByRole('heading', { name: 'Your first save will live here.' })
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Upload an image' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Library items' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Upload an image' }).click();
	await chooserPromise;
});

test('loads older library pages and reaches the end', async ({ page }) => {
	await signUp(page);
	await createPendingImages(page, 30);
	await page.reload();

	const library = page.getByRole('list', { name: 'Library items' });
	const cards = library.getByRole('listitem');
	await expect(cards).toHaveCount(24);
	await expect(page.getByText('Showing the newest 24')).toBeVisible();

	const firstPageTitles = await cards.locator('h3').allTextContents();
	expect(firstPageTitles).toHaveLength(24);
	expect(new Set(firstPageTitles).size).toBe(24);
	await expect(cards.first()).toContainText('Pending');

	const loadMore = page.getByRole('button', { name: 'Load more' });
	await expect(loadMore).toBeVisible();
	await loadMore.click();

	await expect(cards).toHaveCount(30);
	await expect(page.getByText('30 items')).toBeVisible();
	await expect(loadMore).toHaveCount(0);
	const allTitles = await cards.locator('h3').allTextContents();
	expect(allTitles.slice(0, 24)).toEqual(firstPageTitles);
	expect(new Set(allTitles).size).toBe(30);
	expect(allTitles.every((title) => /^save-\d+\.png$/.test(title))).toBe(true);
	await expect(cards.last()).toContainText('Pending');
});

test('pagination still works after an upload refreshes the library', async ({ page }) => {
	await page.route('**/users/*/images/*/original*', async (route) => {
		if (route.request().method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}
		await route.fulfill({ status: 200, headers: corsHeaders });
	});

	await signUp(page);
	await createPendingImages(page, 30);
	await page.reload();

	const library = page.getByRole('list', { name: 'Library items' });
	const cards = library.getByRole('listitem');
	await expect(cards).toHaveCount(24);

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose images', exact: true }).click();
	await (
		await chooserPromise
	).setFiles({
		name: 'fresh.png',
		mimeType: 'image/png',
		buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
	});

	const queue = page.getByRole('list', { name: 'Upload queue' });
	await expect(queue.getByRole('listitem').filter({ hasText: 'fresh.png' })).toContainText(
		'Uploaded — it will be ready soon.'
	);

	const freshCard = library.getByRole('listitem').filter({ hasText: 'fresh.png' });
	await expect(freshCard).toContainText('Pending');
	await expect(cards).toHaveCount(24);
	await expect(page.getByText('Showing the newest 24')).toBeVisible();

	await page.getByRole('button', { name: 'Load more' }).click();
	await expect(cards).toHaveCount(31);
	await expect(page.getByText('31 items')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
	const titles = await cards.locator('h3').allTextContents();
	expect(new Set(titles).size).toBe(31);
	expect(titles).toContain('fresh.png');
});

test('returns a client error for a malformed library cursor', async ({ page }) => {
	await signUp(page);

	const result = await page.evaluate(async () => {
		const response = await fetch('/api/items?cursor=not-a-valid-cursor');
		return { status: response.status, body: await response.json() };
	});

	expect(result).toEqual({
		status: 400,
		body: { message: 'That page link is not valid. Refresh the library and try again.' }
	});
});
