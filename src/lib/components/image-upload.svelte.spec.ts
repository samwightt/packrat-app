import { File as NodeFile } from 'node:buffer';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
	createImageUploadQueue,
	uploadProgressPercent,
	type UploadCreatedItem
} from './image-upload.svelte';

// jsdom requests resolve relative URLs against this origin.
const apiOrigin = 'http://localhost:3000';
const storageUrl = 'https://storage.example/packrat/users/alice/images/:itemId/original';

const createdItem: UploadCreatedItem = {
	id: 'item-1',
	kind: 'image',
	title: 'harbour.png',
	description: null,
	createdAt: '2026-01-01T00:00:00.000Z'
};

const uploadTarget = {
	url: `${storageUrl.replace(':itemId', 'item-1')}?sig=1`,
	contentType: 'image/png',
	expiresInSeconds: 300
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function pngFile(name = 'harbour.png', size = 8): File {
	// jsdom's Blob bytes cannot be read by Vitest's fetch implementation, so tests hand
	// MSW a Node File; the queue only relies on the File surface.
	return new NodeFile([new Uint8Array(size)], name, { type: 'image/png' }) as unknown as File;
}

function imageUploadResponse() {
	return HttpResponse.json({ item: createdItem, upload: uploadTarget }, { status: 201 });
}

interface CreateRequest {
	body: unknown;
}

function captureCreate(requests: CreateRequest[], response: () => Response = imageUploadResponse) {
	return http.post(`${apiOrigin}/api/images`, async ({ request }) => {
		requests.push({ body: await request.json() });
		return response();
	});
}

interface PutRequest {
	url: string;
	contentType: string | null;
	byteSize: number;
}

function capturePut(
	requests: PutRequest[],
	response: () => Response = () => new HttpResponse(null, { status: 200 })
) {
	return http.put(storageUrl, async ({ request }) => {
		requests.push({
			url: request.url,
			contentType: request.headers.get('content-type'),
			byteSize: (await request.arrayBuffer()).byteLength
		});
		return response();
	});
}

describe('uploadProgressPercent', () => {
	it('rounds and caps progress below 100 until the response lands', () => {
		expect(uploadProgressPercent({ lengthComputable: true, loaded: 1, total: 3 })).toBe(33);
		expect(uploadProgressPercent({ lengthComputable: true, loaded: 50, total: 100 })).toBe(50);
		expect(uploadProgressPercent({ lengthComputable: true, loaded: 100, total: 100 })).toBe(99);
	});

	it('ignores events without a usable total', () => {
		expect(uploadProgressPercent({ lengthComputable: false, loaded: 1, total: 2 })).toBeNull();
		expect(uploadProgressPercent({ lengthComputable: true, loaded: 0, total: 0 })).toBeNull();
	});
});

describe('createImageUploadQueue', () => {
	it('rejects unsupported and oversized files locally without calling the server', async () => {
		const queue = createImageUploadQueue();
		const notes = new File(['plain text'], 'notes.txt', { type: 'text/plain' });
		const huge = new File([new Uint8Array(4)], 'huge.png', { type: 'image/png' });
		Object.defineProperty(huge, 'size', { value: 50 * 1024 * 1024 + 1 });

		queue.addFiles([notes, huge]);

		expect(queue.entries).toHaveLength(2);
		expect(queue.entries[0]).toMatchObject({
			filename: 'notes.txt',
			status: 'error',
			retryable: false
		});
		expect(queue.entries[0]?.error).toContain('JPEG, PNG, WebP, GIF, HEIC, or HEIF');
		expect(queue.entries[1]).toMatchObject({ filename: 'huge.png', status: 'error' });
		expect(queue.entries[1]?.error).toContain('50 MB');

		// Neither failure is retryable, so retrying does nothing and makes no request.
		queue.retry(queue.entries[0]!.key);
		expect(queue.entries[0]?.status).toBe('error');

		await queue.dismiss(queue.entries[0]!.key);
		expect(queue.entries.map((entry) => entry.filename)).toEqual(['huge.png']);
	});

	it('creates a pending item, reports it, and uploads the bytes with progress', async () => {
		const creates: CreateRequest[] = [];
		const puts: PutRequest[] = [];
		server.use(captureCreate(creates), capturePut(puts));
		const onCreated = vi.fn();
		const queue = createImageUploadQueue({ onCreated });

		queue.addFiles([pngFile('  harbour.png  ', 8)]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));

		expect(creates).toHaveLength(1);
		expect(creates[0]?.body).toMatchObject({
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 8
		});
		const uploadKey = (creates[0]!.body as { uploadKey: string }).uploadKey;
		expect(uploadKey).toMatch(UUID);
		expect(onCreated).toHaveBeenCalledExactlyOnceWith(createdItem);
		expect(puts).toHaveLength(1);
		expect(puts[0]).toMatchObject({
			url: uploadTarget.url,
			contentType: 'image/png',
			byteSize: 8
		});
		expect(queue.entries[0]).toMatchObject({
			uploadKey,
			status: 'uploaded',
			progress: 100,
			error: null,
			retryable: false,
			itemId: 'item-1'
		});

		await queue.dismiss(queue.entries[0]!.key);
		expect(queue.entries).toEqual([]);
	});

	it('infers a type for HEIC files the browser reports without a MIME type', async () => {
		const creates: CreateRequest[] = [];
		const puts: PutRequest[] = [];
		server.use(
			http.post(`${apiOrigin}/api/images`, async ({ request }) => {
				const body = (await request.json()) as { contentType: string };
				creates.push({ body });
				return HttpResponse.json(
					{
						item: createdItem,
						upload: { ...uploadTarget, contentType: body.contentType }
					},
					{ status: 201 }
				);
			}),
			capturePut(puts)
		);
		const queue = createImageUploadQueue();
		const heic = new NodeFile([new Uint8Array(8)], 'beach.HEIC', {
			type: ''
		}) as unknown as File;

		queue.addFiles([heic]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));

		expect(queue.entries[0]).toMatchObject({ filename: 'beach.HEIC', contentType: 'image/heic' });
		expect(creates[0]?.body).toMatchObject({
			filename: 'beach.HEIC',
			contentType: 'image/heic',
			byteSize: 8
		});
		expect(puts[0]?.contentType).toBe('image/heic');
	});

	it('keeps the entry uploading until storage accepts the body', async () => {
		let release: (response: Response) => void = () => {};
		const inFlight = new Promise<Response>((resolve) => {
			release = resolve;
		});
		server.use(
			captureCreate([]),
			http.put(storageUrl, async ({ request }) => {
				await request.arrayBuffer();
				return inFlight;
			})
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploading'));
		expect(queue.entries[0]?.status).toBe('uploading');

		release(new HttpResponse(null, { status: 200 }));
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));
		expect(queue.entries[0]?.progress).toBe(100);
	});

	it('retries a transient create failure with the same upload key', async () => {
		const creates: CreateRequest[] = [];
		server.use(
			http.post(`${apiOrigin}/api/images`, async ({ request }) => {
				creates.push({ body: await request.json() });
				if (creates.length === 1) {
					return HttpResponse.json({ message: 'Storage is warming up.' }, { status: 503 });
				}
				return imageUploadResponse();
			}),
			capturePut([])
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		expect(queue.entries[0]).toMatchObject({
			error: 'Storage is warming up.',
			retryable: true,
			itemId: null
		});

		queue.retry(queue.entries[0]!.key);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));
		expect(creates).toHaveLength(2);
		const keys = creates.map((create) => (create.body as { uploadKey: string }).uploadKey);
		expect(keys[0]).toMatch(UUID);
		expect(keys[1]).toBe(keys[0]);
		expect(queue.entries[0]).toMatchObject({ itemId: 'item-1', error: null });
	});

	it('does not retry a request the server rejected', async () => {
		let calls = 0;
		server.use(
			captureCreate([], () => {
				calls += 1;
				return HttpResponse.json({ message: 'Check the upload details.' }, { status: 400 });
			})
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		expect(queue.entries[0]).toMatchObject({
			error: 'Check the upload details.',
			retryable: false
		});

		queue.retry(queue.entries[0]!.key);
		expect(calls).toBe(1);
	});

	it('falls back to a generic message for a non-JSON error body', async () => {
		server.use(captureCreate([], () => HttpResponse.text('upstream exploded', { status: 500 })));
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));

		expect(queue.entries[0]).toMatchObject({
			error: 'Could not start the upload.',
			retryable: true
		});
	});

	it('treats a network failure while creating the upload as retryable', async () => {
		server.use(captureCreate([], () => HttpResponse.error()));
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));

		expect(queue.entries[0]).toMatchObject({
			error: 'The upload did not finish. Check your connection and try again.',
			retryable: true
		});
	});

	it('retries a failed PUT with a freshly signed URL for the same item', async () => {
		const freshTarget = {
			url: `${storageUrl.replace(':itemId', 'item-1')}?sig=2`,
			contentType: 'image/png',
			expiresInSeconds: 300
		};
		const puts: PutRequest[] = [];
		let putAttempts = 0;
		let refreshRequests = 0;
		server.use(
			captureCreate([]),
			http.put(storageUrl, async ({ request }) => {
				putAttempts += 1;
				puts.push({
					url: request.url,
					contentType: request.headers.get('content-type'),
					byteSize: (await request.arrayBuffer()).byteLength
				});
				if (putAttempts === 1) return new HttpResponse(null, { status: 500 });
				return new HttpResponse(null, { status: 200 });
			}),
			http.post(`${apiOrigin}/api/images/:itemId/upload-url`, ({ params }) => {
				refreshRequests += 1;
				expect(params.itemId).toBe('item-1');
				return HttpResponse.json(freshTarget);
			})
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		expect(queue.entries[0]).toMatchObject({
			error: 'Storage answered with 500. Try again in a moment.',
			retryable: true,
			itemId: 'item-1'
		});

		queue.retry(queue.entries[0]!.key);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));

		expect(refreshRequests).toBe(1);
		expect(puts.map((put) => put.url)).toEqual([uploadTarget.url, freshTarget.url]);
	});

	it('stops retrying once the server no longer considers the upload pending', async () => {
		let requests = 0;
		server.use(
			captureCreate([]),
			http.put(storageUrl, () => {
				requests += 1;
				return new HttpResponse(null, { status: 403 });
			}),
			http.post(`${apiOrigin}/api/images/:itemId/upload-url`, () => {
				requests += 1;
				return HttpResponse.json(
					{ message: 'That upload is no longer waiting to be sent.' },
					{ status: 404 }
				);
			})
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		expect(queue.entries[0]?.retryable).toBe(true);

		queue.retry(queue.entries[0]!.key);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));

		expect(queue.entries[0]).toMatchObject({
			error: 'That upload is no longer waiting to be sent.',
			retryable: false
		});
		const settledRequests = requests;
		queue.retry(queue.entries[0]!.key);
		expect(requests).toBe(settledRequests);
	});

	it('stops offering retries when a refreshed upload link still gets 403', async () => {
		const freshTarget = {
			url: `${storageUrl.replace(':itemId', 'item-1')}?sig=2`,
			contentType: 'image/png',
			expiresInSeconds: 300
		};
		const puts: PutRequest[] = [];
		let refreshRequests = 0;
		server.use(
			captureCreate([]),
			http.put(storageUrl, async ({ request }) => {
				puts.push({
					url: request.url,
					contentType: request.headers.get('content-type'),
					byteSize: (await request.arrayBuffer()).byteLength
				});
				return new HttpResponse(null, { status: 403 });
			}),
			http.post(`${apiOrigin}/api/images/:itemId/upload-url`, () => {
				refreshRequests += 1;
				return HttpResponse.json(freshTarget);
			})
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		expect(queue.entries[0]).toMatchObject({
			error: 'Storage rejected the upload link. Try again to refresh it.',
			retryable: true
		});

		queue.retry(queue.entries[0]!.key);
		await vi.waitFor(() =>
			expect(queue.entries[0]).toMatchObject({ status: 'error', retryable: false })
		);
		expect(queue.entries[0]?.error).toBe(
			'Storage rejected the file. Check its type and size, then add it again.'
		);
		expect(refreshRequests).toBe(1);
		expect(puts.map((put) => put.url)).toEqual([uploadTarget.url, freshTarget.url]);

		queue.retry(queue.entries[0]!.key);
		expect(refreshRequests).toBe(1);
		expect(puts).toHaveLength(2);
	});

	it('discards a failed pending item when dismissed', async () => {
		const deletes: string[] = [];
		const onDiscarded = vi.fn();
		server.use(
			captureCreate([]),
			capturePut([], () => new HttpResponse(null, { status: 500 })),
			http.delete(`${apiOrigin}/api/images/:itemId`, ({ request }) => {
				deletes.push(request.url);
				return new HttpResponse(null, { status: 204 });
			})
		);
		const queue = createImageUploadQueue({ onDiscarded });

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));
		await queue.dismiss(queue.entries[0]!.key);

		expect(queue.entries).toEqual([]);
		expect(deletes).toEqual([`${apiOrigin}/api/images/item-1`]);
		expect(onDiscarded).toHaveBeenCalledExactlyOnceWith('item-1');
	});

	it('keeps the created item when an uploaded entry is dismissed', async () => {
		const deletes: string[] = [];
		const onDiscarded = vi.fn();
		server.use(
			captureCreate([]),
			capturePut([]),
			http.delete(`${apiOrigin}/api/images/:itemId`, ({ request }) => {
				deletes.push(request.url);
				return new HttpResponse(null, { status: 204 });
			})
		);
		const queue = createImageUploadQueue({ onDiscarded });

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('uploaded'));
		await queue.dismiss(queue.entries[0]!.key);

		expect(queue.entries).toEqual([]);
		expect(deletes).toEqual([]);
		expect(onDiscarded).not.toHaveBeenCalled();
	});

	it('reports storage connection failures as retryable', async () => {
		server.use(
			captureCreate([]),
			http.put(storageUrl, () => HttpResponse.error())
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile()]);
		await vi.waitFor(() => expect(queue.entries[0]?.status).toBe('error'));

		expect(queue.entries[0]).toMatchObject({
			error: 'Could not reach storage. Check your connection and try again.',
			retryable: true
		});
	});

	it('runs at most two uploads at once and drains the rest as they finish', async () => {
		const releases: Array<(response: Response) => void> = [];
		server.use(
			captureCreate([]),
			http.put(
				storageUrl,
				() =>
					new Promise<Response>((resolve) => {
						releases.push(resolve);
					})
			)
		);
		const queue = createImageUploadQueue();

		queue.addFiles([pngFile('one.png'), pngFile('two.png'), pngFile('three.png')]);
		await vi.waitFor(() => expect(releases).toHaveLength(2));
		expect(queue.entries.map((entry) => entry.status)).toEqual([
			'uploading',
			'uploading',
			'waiting'
		]);

		releases[0]!(new HttpResponse(null, { status: 200 }));
		await vi.waitFor(() => expect(releases).toHaveLength(3));
		expect(queue.entries.map((entry) => entry.status)).toEqual([
			'uploaded',
			'uploading',
			'uploading'
		]);

		releases[1]!(new HttpResponse(null, { status: 200 }));
		releases[2]!(new HttpResponse(null, { status: 200 }));
		await vi.waitFor(() =>
			expect(queue.entries.map((entry) => entry.status)).toEqual([
				'uploaded',
				'uploaded',
				'uploaded'
			])
		);
	});
});
