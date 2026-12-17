import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { testImageFactory } from '../../../tests/factories/image';
import { testItemFactory } from '../../../tests/factories/item';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { images, items } from './db/schema';
import { handleStorageEventNotification, parseImageOriginalKey } from './storage-events';

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

async function setup() {
	const connection = await createDatabase({ driver: 'pglite' });
	close = connection.close;

	await connection.db.insert(user).values([
		{ id: 'owner-1', name: 'Owner One', email: 'owner-1@example.com' },
		{ id: 'owner-2', name: 'Owner Two', email: 'owner-2@example.com' }
	]);

	return connection.db;
}

function notificationFor(
	key: string,
	eventName = 's3:ObjectCreated:Put'
): Parameters<typeof handleStorageEventNotification>[0] {
	return {
		Records: [
			{
				eventName,
				s3: { bucket: { name: 'packrat' }, object: { key: encodeURIComponent(key) } }
			}
		]
	};
}

describe('parseImageOriginalKey', () => {
	it('URL-decodes image original keys and rejects derivatives and unrelated keys', () => {
		expect(parseImageOriginalKey('users%2Fowner-1%2Fimages%2Fitem-1%2Foriginal')).toEqual({
			ownerId: 'owner-1',
			itemId: 'item-1',
			key: 'users/owner-1/images/item-1/original'
		});
		expect(parseImageOriginalKey('users/owner-1/images/item-1/original')).not.toBeNull();
		expect(
			parseImageOriginalKey('users/owner-1/images/item-1/derivatives/thumbnail.webp')
		).toBeNull();
		expect(parseImageOriginalKey('users/owner-1/images/item-1/preview')).toBeNull();
		expect(parseImageOriginalKey('users/owner-1/notes/item-1/original')).toBeNull();
		expect(parseImageOriginalKey('users/%E0%A4%A/images/item-1/original')).toBeNull();
	});
});

describe('handleStorageEventNotification', () => {
	it('marks a matching pending image processing and enqueues its item', async () => {
		const db = await setup();
		const item = testItemFactory.build({ id: 'item-1', ownerId: 'owner-1' });
		const image = testImageFactory.build({
			itemId: item.id,
			originalKey: 'users/owner-1/images/item-1/original',
			uploadKey: 'upload-1'
		});
		await db.insert(items).values(item);
		await db.insert(images).values(image);
		const enqueue = vi.fn(async () => 'job-1');

		const result = await handleStorageEventNotification(notificationFor(image.originalKey), {
			db,
			enqueueImageProcess: enqueue
		});

		expect(result).toEqual({ enqueued: 1 });
		expect(enqueue).toHaveBeenCalledExactlyOnceWith('item-1', 'owner-1');
		const [stored] = await db.select().from(images).where(eq(images.itemId, 'item-1'));
		expect(stored?.status).toBe('processing');
	});

	it('is idempotent when the same event is delivered again', async () => {
		const db = await setup();
		const item = testItemFactory.build({ id: 'item-1', ownerId: 'owner-1' });
		const image = testImageFactory.build({
			itemId: item.id,
			originalKey: 'users/owner-1/images/item-1/original',
			uploadKey: 'upload-1'
		});
		await db.insert(items).values(item);
		await db.insert(images).values(image);
		const enqueue = vi.fn(async () => 'job-1');
		const payload = notificationFor(image.originalKey);

		await handleStorageEventNotification(payload, { db, enqueueImageProcess: enqueue });
		const duplicate = await handleStorageEventNotification(payload, {
			db,
			enqueueImageProcess: enqueue
		});

		expect(duplicate).toEqual({ enqueued: 0 });
		expect(enqueue).toHaveBeenCalledTimes(1);
	});

	it('ignores derivatives, unrelated keys, non-created events, and stale images', async () => {
		const db = await setup();
		const item = testItemFactory.build({ id: 'item-1', ownerId: 'owner-1' });
		const image = testImageFactory.build({
			itemId: item.id,
			originalKey: 'users/owner-1/images/item-1/original',
			uploadKey: 'upload-1'
		});
		await db.insert(items).values(item);
		await db.insert(images).values(image);
		const enqueue = vi.fn(async () => 'job-1');

		for (const payload of [
			notificationFor('users/owner-1/images/item-1/derivatives/thumb.webp'),
			notificationFor('archive/keepsake.png'),
			notificationFor(image.originalKey, 's3:ObjectRemoved:Delete'),
			notificationFor('users/owner-2/images/item-1/original'),
			notificationFor('users/owner-1/images/missing/original')
		]) {
			expect(
				await handleStorageEventNotification(payload, { db, enqueueImageProcess: enqueue })
			).toEqual({ enqueued: 0 });
		}

		expect(enqueue).not.toHaveBeenCalled();
		const [stored] = await db.select().from(images).where(eq(images.itemId, 'item-1'));
		expect(stored?.status).toBe('pending');
	});

	it('ignores images that already moved past pending and soft-deleted items', async () => {
		const db = await setup();
		const readyItem = testItemFactory.build({ id: 'item-ready', ownerId: 'owner-1' });
		const deletedItem = testItemFactory.build({
			id: 'item-deleted',
			ownerId: 'owner-1',
			deletedAt: new Date('2026-01-01T00:00:00.000Z')
		});
		await db.insert(items).values([readyItem, deletedItem]);
		await db.insert(images).values([
			testImageFactory.build({
				itemId: readyItem.id,
				originalKey: 'users/owner-1/images/item-ready/original',
				uploadKey: 'upload-ready',
				status: 'ready'
			}),
			testImageFactory.build({
				itemId: deletedItem.id,
				originalKey: 'users/owner-1/images/item-deleted/original',
				uploadKey: 'upload-deleted'
			})
		]);
		const enqueue = vi.fn(async () => 'job-1');

		expect(
			await handleStorageEventNotification(
				notificationFor('users/owner-1/images/item-ready/original'),
				{ db, enqueueImageProcess: enqueue }
			)
		).toEqual({ enqueued: 0 });
		expect(
			await handleStorageEventNotification(
				notificationFor('users/owner-1/images/item-deleted/original'),
				{ db, enqueueImageProcess: enqueue }
			)
		).toEqual({ enqueued: 0 });
		expect(enqueue).not.toHaveBeenCalled();
	});

	it('returns the image to pending when enqueueing fails so redelivery can retry', async () => {
		const db = await setup();
		const item = testItemFactory.build({ id: 'item-1', ownerId: 'owner-1' });
		const image = testImageFactory.build({
			itemId: item.id,
			originalKey: 'users/owner-1/images/item-1/original',
			uploadKey: 'upload-1'
		});
		await db.insert(items).values(item);
		await db.insert(images).values(image);
		const enqueue = vi
			.fn()
			.mockRejectedValueOnce(new Error('queue unavailable'))
			.mockResolvedValueOnce('job-1');

		await expect(
			handleStorageEventNotification(notificationFor(image.originalKey), {
				db,
				enqueueImageProcess: enqueue
			})
		).rejects.toThrow('queue unavailable');
		const [stored] = await db.select().from(images).where(eq(images.itemId, 'item-1'));
		expect(stored?.status).toBe('pending');

		expect(
			await handleStorageEventNotification(notificationFor(image.originalKey), {
				db,
				enqueueImageProcess: enqueue
			})
		).toEqual({ enqueued: 1 });
	});
});
