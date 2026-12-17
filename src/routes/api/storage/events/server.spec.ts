import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { testImageFactory } from '../../../../../tests/factories/image';
import { testItemFactory } from '../../../../../tests/factories/item';

const TOKEN = 'route-test-token';
const enqueueImageProcessJob = vi.hoisted(() =>
	vi.fn(async (_itemId: string, _ownerId: string) => 'job-1')
);

vi.mock('$app/env/private', () => ({
	DATABASE_DRIVER: 'pglite',
	DATABASE_URL: undefined,
	PGLITE_TEST_MODE: false,
	STORAGE_WEBHOOK_TOKEN: TOKEN
}));
vi.mock('#lib/server/queue-runtime.ts', () => ({ enqueueImageProcessJob }));

const { db } = await import('#lib/server/db/index.ts');
const { POST } = await import('./+server.ts');
const { user } = await import('#lib/server/db/auth.schema.ts');
const { images, items } = await import('#lib/server/db/schema.ts');

let sequence = 0;

afterEach(async () => {
	enqueueImageProcessJob.mockClear();
	await db.delete(items);
	await db.delete(user);
});

async function seedPendingImage(options: { status?: 'pending' | 'processing' | 'ready' } = {}) {
	const n = ++sequence;
	const ownerId = `owner-${n}`;
	const itemId = `item-${n}`;
	const originalKey = `users/${ownerId}/images/${itemId}/original`;
	await db.insert(user).values({
		id: ownerId,
		name: `Owner ${n}`,
		email: `owner-${n}@example.com`
	});
	await db.insert(items).values(testItemFactory.build({ id: itemId, ownerId, kind: 'image' }));
	await db.insert(images).values(
		testImageFactory.build({
			itemId,
			originalKey,
			uploadKey: `upload-${n}`,
			status: options.status ?? 'pending'
		})
	);
	return { ownerId, itemId, originalKey };
}

function eventFor(rawKey: string) {
	return {
		EventName: 's3:ObjectCreated:Put',
		Records: [
			{
				eventName: 's3:ObjectCreated:Put',
				s3: {
					bucket: { name: 'packrat' },
					object: { key: encodeURIComponent(rawKey) }
				}
			}
		]
	};
}

async function sendEvent(body: unknown, token: string | null = TOKEN) {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (token !== null) headers.set('authorization', `Bearer ${token}`);
	return POST({
		request: new Request('http://localhost/api/storage/events', {
			method: 'POST',
			headers,
			body: JSON.stringify(body)
		})
	} as never);
}

async function imageStatus(itemId: string) {
	const [row] = await db.select().from(images).where(eq(images.itemId, itemId));
	return row?.status;
}

describe('POST /api/storage/events', () => {
	it('enqueues processing for a valid upload event', async () => {
		const { ownerId, itemId, originalKey } = await seedPendingImage();

		const response = await sendEvent(eventFor(originalKey));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ enqueued: 1 });
		expect(enqueueImageProcessJob).toHaveBeenCalledExactlyOnceWith(itemId, ownerId);
		expect(await imageStatus(itemId)).toBe('processing');
	});

	it('is idempotent for duplicate deliveries', async () => {
		const { ownerId, itemId, originalKey } = await seedPendingImage();
		const payload = eventFor(originalKey);

		const first = await sendEvent(payload);
		const second = await sendEvent(payload);

		expect(first.status).toBe(200);
		expect(await first.json()).toEqual({ enqueued: 1 });
		expect(second.status).toBe(200);
		expect(await second.json()).toEqual({ enqueued: 0 });
		expect(enqueueImageProcessJob).toHaveBeenCalledExactlyOnceWith(itemId, ownerId);
		expect(await imageStatus(itemId)).toBe('processing');
	});

	it('rejects a missing or wrong bearer token with 401', async () => {
		const { itemId, originalKey } = await seedPendingImage();
		const payload = eventFor(originalKey);

		const missing = await sendEvent(payload, null);
		const wrong = await sendEvent(payload, 'wrong-token');

		expect(missing.status).toBe(401);
		expect(wrong.status).toBe(401);
		expect(enqueueImageProcessJob).not.toHaveBeenCalled();
		expect(await imageStatus(itemId)).toBe('pending');
	});

	it('ignores unrelated keys', async () => {
		const { ownerId, itemId } = await seedPendingImage();

		const response = await sendEvent(eventFor(`users/${ownerId}/notes/${itemId}/original`));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ enqueued: 0 });
		expect(enqueueImageProcessJob).not.toHaveBeenCalled();
		expect(await imageStatus(itemId)).toBe('pending');
	});

	it('ignores derivative keys written by image processing', async () => {
		const { ownerId, itemId } = await seedPendingImage();

		const response = await sendEvent(
			eventFor(`users/${ownerId}/images/${itemId}/derivatives/thumbnail.webp`)
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ enqueued: 0 });
		expect(enqueueImageProcessJob).not.toHaveBeenCalled();
		expect(await imageStatus(itemId)).toBe('pending');
	});

	it('ignores unknown and already-processed images', async () => {
		const { originalKey } = await seedPendingImage({ status: 'processing' });

		const response = await sendEvent(eventFor(originalKey));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ enqueued: 0 });
		expect(enqueueImageProcessJob).not.toHaveBeenCalled();

		const missing = await sendEvent(eventFor('users/owner-1/images/missing/original'));
		expect(missing.status).toBe(200);
		expect(await missing.json()).toEqual({ enqueued: 0 });
	});

	it('ignores a key whose owner does not match the image owner', async () => {
		const { itemId, originalKey } = await seedPendingImage();
		const mismatchedKey = originalKey.replace(/^users\/[^/]+/, 'users/someone-else');

		const response = await sendEvent(eventFor(mismatchedKey));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ enqueued: 0 });
		expect(enqueueImageProcessJob).not.toHaveBeenCalled();
		expect(await imageStatus(itemId)).toBe('pending');
	});

	it('rejects malformed JSON and payloads with 400', async () => {
		const malformed = await POST({
			request: new Request('http://localhost/api/storage/events', {
				method: 'POST',
				headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
				body: 'not json'
			})
		} as never);
		expect(malformed.status).toBe(400);

		const invalid = await sendEvent({ EventName: 's3:ObjectCreated:Put' });
		expect(invalid.status).toBe(400);
	});
});
