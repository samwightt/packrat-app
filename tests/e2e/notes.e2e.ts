import type { Page } from '@playwright/test';
import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

async function signUp(page: Page) {
	const testUser = testUserFactory.build();

	await page.goto('/signup');
	await page.getByLabel('Name').fill(testUser.name);
	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL('/');
}

async function createNote(page: Page, title: string, body: string): Promise<string> {
	await page.getByRole('button', { name: 'New note' }).click();
	await expect(page).toHaveURL('/notes/new');

	await page.getByLabel('Title').fill(title);
	await page.getByLabel('Note body').fill(body);
	await page.waitForURL(/\/items\/[0-9a-f-]+$/);
	await expect(page.getByText('Saved ✓')).toBeVisible();

	return new URL(page.url()).pathname.split('/').pop()!;
}

test('creates a note, autosaves it, and keeps it after reload', async ({ page }) => {
	const noteRequests: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/api/notes')) {
			noteRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
		}
	});

	await signUp(page);
	await page.getByRole('button', { name: 'New note' }).click();

	await expect(page).toHaveURL('/notes/new');
	await expect(page.getByLabel('Title')).toHaveAttribute('placeholder', 'Untitled');
	await expect(page.getByLabel('Title')).toHaveValue('');
	await expect(page.getByLabel('Note body')).toHaveValue('');
	expect(noteRequests).toEqual([]);

	await page.getByLabel('Title').fill('Trip ideas');
	await page.getByLabel('Note body').fill('Walk the harbour at dawn.\nFind the bakery.');
	await expect(page.getByText('Saving…')).toBeVisible();

	await page.waitForURL(/\/items\/[0-9a-f-]+$/);
	await expect(page.getByText('Saved ✓')).toBeVisible();
	await expect(page.getByText(/Created/)).toBeVisible();
	await expect(page.getByText(/Updated/)).toBeVisible();
	// The first save creates the note; any later saves in the same flow are updates to it.
	expect(noteRequests[0]).toBe('POST /api/notes');
	const createdId = new URL(page.url()).pathname.split('/').pop();
	expect(
		noteRequests.slice(1).every((request) => request === `PATCH /api/notes/${createdId}`)
	).toBe(true);

	const noteUrl = page.url();
	await page.reload();

	await expect(page).toHaveURL(noteUrl);
	await expect(page.getByLabel('Title')).toHaveValue('Trip ideas');
	await expect(page.getByLabel('Note body')).toHaveValue(
		'Walk the harbour at dawn.\nFind the bakery.'
	);
	await expect(page.getByText('Saved ✓')).toBeVisible();

	// The first save replaced /notes/new, so Back goes straight to the library.
	await page.goBack();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { name: 'Good things, kept close.' })).toBeVisible();
});

test('keeps typing when focus moves from the title into the body', async ({ page }) => {
	await signUp(page);
	await page.getByRole('button', { name: 'New note' }).click();

	await page.getByLabel('Title').fill('Trip ideas');
	await page.getByLabel('Note body').click();
	await page.getByLabel('Note body').pressSequentially('Walk the harbour at dawn.', {
		delay: 25
	});

	await page.waitForURL(/\/items\/[0-9a-f-]+$/);
	await expect(page.getByText('Saved ✓')).toBeVisible();
	await page.reload();
	await expect(page.getByLabel('Title')).toHaveValue('Trip ideas');
	await expect(page.getByLabel('Note body')).toHaveValue('Walk the harbour at dawn.');
});

test('abandoning an empty new note creates nothing', async ({ page }) => {
	const creates: string[] = [];
	page.on('request', (request) => {
		if (request.method() === 'POST' && request.url().endsWith('/api/notes')) {
			creates.push(request.url());
		}
	});

	await signUp(page);
	await page.getByRole('button', { name: 'New note' }).click();
	await expect(page).toHaveURL('/notes/new');

	// Even after focusing and leaving the empty fields, nothing is created.
	await page.getByLabel('Title').click();
	await page.getByLabel('Note body').click();
	await page.getByRole('link', { name: /Library/ }).click();
	await expect(page).toHaveURL('/');
	await page.waitForTimeout(1200);

	expect(creates).toEqual([]);
	await expect(
		page.getByRole('heading', { name: 'Your first save will live here.' })
	).toBeVisible();
});

test('flushes edits made mid-typing before navigating away', async ({ page }) => {
	await signUp(page);
	const noteId = await createNote(page, 'Draft', 'First paragraph.');

	const noteUrl = `/items/${noteId}`;
	await page.getByLabel('Title').fill('Final title');
	await page.getByLabel('Note body').fill('First paragraph. And a hurried ending.');
	await expect(page.getByText('Saving…')).toBeVisible();

	// Navigate before the debounce fires.
	await page.getByRole('link', { name: /Library/ }).click();
	await expect(page).toHaveURL('/');

	await page.goto(noteUrl);
	await expect(page.getByLabel('Title')).toHaveValue('Final title');
	await expect(page.getByLabel('Note body')).toHaveValue('First paragraph. And a hurried ending.');
});

test('shows a conflict when another tab saved first and reloads on request', async ({
	page,
	context
}) => {
	await signUp(page);
	await createNote(page, 'Shared note', 'Original body');
	const noteUrl = page.url();

	const otherTab = await context.newPage();
	await otherTab.goto(noteUrl);
	await expect(otherTab.getByLabel('Note body')).toHaveValue('Original body');

	await page.getByLabel('Note body').fill('Saved from the first tab');
	await expect(page.getByText('Saved ✓')).toBeVisible();

	await otherTab.getByLabel('Note body').fill('Typed in the stale tab');
	await expect(otherTab.getByText('This note changed elsewhere')).toBeVisible();
	await expect(otherTab.getByLabel('Note body')).toHaveValue('Typed in the stale tab');

	await otherTab.getByRole('button', { name: 'Reload' }).click();
	await expect(otherTab.getByLabel('Note body')).toHaveValue('Saved from the first tab');
	await expect(otherTab.getByText('This note changed elsewhere')).toHaveCount(0);

	await otherTab.close();
});

test('returns 404 for another user trying to open a note', async ({ page, browser }) => {
	await signUp(page);
	const noteId = await createNote(page, 'Private', 'Only mine');

	const otherContext = await browser.newContext();
	const otherPage = await otherContext.newPage();
	await signUp(otherPage);

	const response = await otherPage.goto(`/items/${noteId}`);
	expect(response?.status()).toBe(404);

	const apiResponse = await otherContext.request.get(`/api/notes/${noteId}`);
	expect(apiResponse.status()).toBe(404);

	await otherContext.close();
});
