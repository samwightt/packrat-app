import type { Page } from '@playwright/test';
import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

const corsHeaders = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'PUT, OPTIONS',
	'access-control-allow-headers': 'content-type'
};

function imageBytes(size: number, fill: number) {
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(size - 4, fill)]);
}

async function signUp(page: Page) {
	const testUser = testUserFactory.build();

	await page.goto('/signup');
	await page.getByLabel('Name').fill(testUser.name);
	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL('/');
}

test('uploads several images with progress, a retry, and pending placeholders', async ({
	page
}) => {
	const harbour = { name: 'harbour.png', mimeType: 'image/png', buffer: imageBytes(1200, 1) };
	const flaky = { name: 'flaky.png', mimeType: 'image/png', buffer: imageBytes(2400, 2) };
	const broken = { name: 'broken.png', mimeType: 'image/png', buffer: imageBytes(3600, 3) };
	const flakySize = flaky.buffer.length;
	const brokenSize = broken.buffer.length;
	let flakyFailed = false;

	await page.route('**/users/*/images/*/original*', async (route) => {
		const request = route.request();
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		// Hold the PUT briefly so the upload progress state is observable, fail the first attempt
		// for one file to exercise retry, and always fail another to exercise discarding.
		await new Promise((resolve) => setTimeout(resolve, 500));
		const size = request.postDataBuffer()?.length;
		if (size === brokenSize) {
			await route.fulfill({ status: 500, headers: corsHeaders });
			return;
		}
		if (!flakyFailed && size === flakySize) {
			flakyFailed = true;
			await route.fulfill({ status: 500, headers: corsHeaders });
			return;
		}
		await route.fulfill({ status: 200, headers: corsHeaders });
	});

	await signUp(page);

	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose images', exact: true }).click();
	await (await chooserPromise).setFiles([harbour, flaky, broken]);

	const queue = page.getByRole('list', { name: 'Upload queue' });
	const harbourUpload = queue.getByRole('listitem').filter({ hasText: 'harbour.png' });
	const flakyUpload = queue.getByRole('listitem').filter({ hasText: 'flaky.png' });
	const brokenUpload = queue.getByRole('listitem').filter({ hasText: 'broken.png' });
	const library = page.getByRole('list', { name: 'Library items' });

	await expect(queue.getByRole('progressbar', { name: 'Uploading harbour.png' })).toBeVisible();
	await expect(harbourUpload).toContainText('Uploaded — it will be ready soon.');

	await expect(flakyUpload.getByRole('alert')).toContainText('Storage answered with 500');
	await expect(flakyUpload.getByRole('button', { name: 'Retry' })).toBeVisible();

	// Creating rows happens before the PUT, so both items are pending placeholders right away.
	const harbourCard = library.getByRole('listitem').filter({ hasText: 'harbour.png' });
	const flakyCard = library.getByRole('listitem').filter({ hasText: 'flaky.png' });
	await expect(harbourCard.getByRole('heading', { name: 'harbour.png' })).toBeVisible();
	await expect(harbourCard).toContainText('Pending');
	await expect(flakyCard.getByRole('heading', { name: 'flaky.png' })).toBeVisible();
	await expect(flakyCard).toContainText('Pending');

	await flakyUpload.getByRole('button', { name: 'Retry' }).click();
	await expect(flakyUpload).toContainText('Uploaded — it will be ready soon.');
	await expect(flakyUpload.getByRole('alert')).toHaveCount(0);

	// Dismissing a failed upload removes its pending placeholder instead of leaving it behind.
	await expect(brokenUpload.getByRole('alert')).toContainText('Storage answered with 500');
	const brokenCard = library.getByRole('listitem').filter({ hasText: 'broken.png' });
	await expect(brokenCard.getByRole('heading', { name: 'broken.png' })).toBeVisible();
	await brokenUpload
		.getByRole('button', { name: 'Remove broken.png and discard its pending item' })
		.click();
	await expect(brokenUpload).toHaveCount(0);
	await expect(brokenCard).toHaveCount(0);

	await page.reload();
	await expect(library.getByRole('heading', { name: 'harbour.png' })).toBeVisible();
	await expect(library.getByRole('heading', { name: 'flaky.png' })).toBeVisible();
	await expect(library.getByRole('heading', { name: 'broken.png' })).toHaveCount(0);
	await expect(library.getByRole('listitem').filter({ hasText: 'flaky.png' })).toContainText(
		'Pending'
	);
});

test('rejects an unsupported file dropped onto the library before uploading', async ({ page }) => {
	const imageRequests: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/api/images')) imageRequests.push(request.url());
	});

	await signUp(page);

	await page.evaluate(() => {
		const transfer = new DataTransfer();
		transfer.items.add(new File(['not an image'], 'notes.txt', { type: 'text/plain' }));
		const zone = document.querySelector('[aria-label="Drop images to upload"]');
		if (!zone) throw new Error('Drop zone not found');
		for (const type of ['dragenter', 'dragover', 'drop']) {
			zone.dispatchEvent(
				new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer })
			);
		}
	});

	const queue = page.getByRole('list', { name: 'Upload queue' });
	const entry = queue.getByRole('listitem').filter({ hasText: 'notes.txt' });
	await expect(entry.getByRole('alert')).toContainText('JPEG, PNG, WebP, GIF, HEIC, or HEIF');
	await expect(entry.getByRole('button', { name: 'Retry' })).toHaveCount(0);
	await expect(page.getByRole('list', { name: 'Library items' })).toHaveCount(0);
	await expect(
		page.getByRole('heading', { name: 'Your first save will live here.' })
	).toBeVisible();
	expect(imageRequests).toEqual([]);
});

test('uploads a HEIC image dropped with no MIME type', async ({ page }) => {
	const putRequests: Array<{ contentType: string | null }> = [];
	await page.route('**/users/*/images/*/original*', async (route) => {
		const request = route.request();
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}
		putRequests.push({ contentType: request.headers()['content-type'] ?? null });
		await route.fulfill({ status: 200, headers: corsHeaders });
	});

	await signUp(page);

	await page.evaluate(() => {
		const transfer = new DataTransfer();
		transfer.items.add(new File([new Uint8Array([1, 2, 3, 4])], 'beach.HEIC', { type: '' }));
		const zone = document.querySelector('[aria-label="Drop images to upload"]');
		if (!zone) throw new Error('Drop zone not found');
		for (const type of ['dragenter', 'dragover', 'drop']) {
			zone.dispatchEvent(
				new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer })
			);
		}
	});

	const queue = page.getByRole('list', { name: 'Upload queue' });
	const entry = queue.getByRole('listitem').filter({ hasText: 'beach.HEIC' });
	await expect(entry).toContainText('Uploaded — it will be ready soon.');
	expect(putRequests).toEqual([{ contentType: 'image/heic' }]);
	const library = page.getByRole('list', { name: 'Library items' });
	await expect(library.getByRole('heading', { name: 'beach.HEIC' })).toBeVisible();
});

test('labels a full library page as showing only the newest items', async ({ page }) => {
	await signUp(page);

	const statuses = await page.evaluate(async () => {
		const results: number[] = [];
		for (let index = 0; index < 25; index += 1) {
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
	});
	expect(statuses.every((status) => status === 201)).toBe(true);

	await page.reload();
	const library = page.getByRole('list', { name: 'Library items' });
	await expect(library.getByRole('listitem')).toHaveCount(24);
	await expect(page.getByText('Showing the newest 24')).toBeVisible();
});
