import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { UploadEntry } from './image-upload.svelte';
import UploadQueue from './UploadQueue.svelte';

function entry(overrides: Partial<UploadEntry> = {}): UploadEntry {
	return {
		key: 'upload-1',
		uploadKey: '11111111-1111-4111-8111-111111111111',
		filename: 'harbour.png',
		contentType: 'image/png',
		byteSize: 8,
		status: 'waiting',
		progress: 0,
		error: null,
		retryable: false,
		itemId: null,
		...overrides
	};
}

describe('UploadQueue', () => {
	it('renders nothing when there are no uploads', () => {
		const { container } = render(UploadQueue, {
			entries: [],
			onRetry: vi.fn(),
			onDismiss: vi.fn()
		});

		expect(container.querySelector('ul')).toBeNull();
	});

	it('shows the state of each upload', () => {
		render(UploadQueue, {
			entries: [
				entry({ key: 'a' }),
				entry({ key: 'b', filename: 'creating.png', status: 'creating' }),
				entry({ key: 'c', status: 'uploading', progress: 42 }),
				entry({ key: 'd', filename: 'kitchen.png', status: 'uploaded', progress: 100 }),
				entry({
					key: 'e',
					filename: 'notes.txt',
					status: 'error',
					error: 'That file cannot be uploaded.'
				})
			],
			onRetry: vi.fn(),
			onDismiss: vi.fn()
		});

		expect(screen.getByRole('list', { name: 'Upload queue' })).toBeTruthy();
		expect(screen.getByText('Waiting')).toBeTruthy();
		expect(screen.getByText('Preparing the upload…')).toBeTruthy();
		expect(screen.getByText('Uploading 42%')).toBeTruthy();
		expect(screen.getByRole('progressbar', { name: 'Uploading harbour.png' })).toBeTruthy();
		expect(screen.getByText('Uploaded — it will be ready soon.')).toBeTruthy();
		expect(screen.getByRole('alert').textContent).toBe('That file cannot be uploaded.');
	});

	it('calls back for retryable failures and finished entries', async () => {
		const onRetry = vi.fn();
		const onDismiss = vi.fn();
		render(UploadQueue, {
			entries: [
				entry({ key: 'a', status: 'error', error: 'Storage answered with 500.', retryable: true })
			],
			onRetry,
			onDismiss
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		expect(onRetry).toHaveBeenCalledExactlyOnceWith('a');

		await fireEvent.click(
			screen.getByRole('button', { name: 'Remove harbour.png from the upload list' })
		);
		expect(onDismiss).toHaveBeenCalledExactlyOnceWith('a');
	});

	it('says a failed upload with an item will discard the pending item', async () => {
		const onDismiss = vi.fn();
		render(UploadQueue, {
			entries: [
				entry({
					key: 'a',
					status: 'error',
					error: 'Storage answered with 500.',
					retryable: true,
					itemId: 'item-1'
				}),
				entry({
					key: 'b',
					filename: 'done.png',
					status: 'uploaded',
					progress: 100,
					itemId: 'item-2'
				})
			],
			onRetry: vi.fn(),
			onDismiss
		});

		expect(
			screen.getByRole('button', { name: 'Remove harbour.png and discard its pending item' })
		).toBeTruthy();
		expect(
			screen.getByRole('button', { name: 'Remove done.png from the upload list' })
		).toBeTruthy();

		await fireEvent.click(
			screen.getByRole('button', { name: 'Remove harbour.png and discard its pending item' })
		);
		expect(onDismiss).toHaveBeenCalledExactlyOnceWith('a');
	});

	it('hides Retry when the failure cannot be retried', () => {
		render(UploadQueue, {
			entries: [
				entry({ status: 'error', error: 'That file cannot be uploaded.', retryable: false })
			],
			onRetry: vi.fn(),
			onDismiss: vi.fn()
		});

		expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
		expect(
			screen.getByRole('button', { name: 'Remove harbour.png from the upload list' })
		).toBeTruthy();
	});
});
