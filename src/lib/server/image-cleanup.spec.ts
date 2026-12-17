import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { testImageFactory } from '../../../tests/factories/image';
import { testItemFactory } from '../../../tests/factories/item';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { images, items } from './db/schema';
import { cleanupStalePendingImages } from './image-cleanup';

const NOW = new Date('2026-01-02T12:00:00.000Z');
const OLD = new Date('2026-01-01T10:00:00.000Z');
const RECENT = new Date('2026-01-02T00:00:00.000Z');

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

async function setup() {
	const connection = await createDatabase({ driver: 'pglite' });
	close = connection.close;
	await connection.db.insert(user).values({
		id: 'owner-1',
		name: 'Owner One',
		email: 'owner-1@example.com'
	});
	const storage = { deleteObject: vi.fn(async () => {}) };
	return { db: connection.db, storage };
}

async function seed(
	db: Awaited<ReturnType<typeof setup>>['db'],
	options: {
		id: string;
		status?: 'pending' | 'processing' | 'ready' | 'failed';
		createdAt?: Date;
		deletedAt?: Date | null;
	}
) {
	const originalKey = `users/owner-1/images/${options.id}/original`;
	await db.insert(items).values(
		testItemFactory.build({
			id: options.id,
			ownerId: 'owner-1',
			createdAt: options.createdAt,
			deletedAt: options.deletedAt ?? null
		})
	);
	await db.insert(images).values(
		testImageFactory.build({
			itemId: options.id,
			originalKey,
			uploadKey: `upload-${options.id}`,
			status: options.status ?? 'pending'
		})
	);
	return originalKey;
}

describe('cleanupStalePendingImages', () => {
	it('deletes pending items and their objects after 24 hours, leaving recent and claimed images alone', async () => {
		const { db, storage } = await setup();
		const staleKey = await seed(db, { id: 'stale', createdAt: OLD });
		await seed(db, { id: 'recent', createdAt: RECENT });
		await seed(db, { id: 'processing', createdAt: OLD, status: 'processing' });
		await seed(db, { id: 'ready', createdAt: OLD, status: 'ready' });
		await seed(db, { id: 'failed', createdAt: OLD, status: 'failed' });
		await seed(db, { id: 'removed', createdAt: OLD, deletedAt: OLD });

		const result = await cleanupStalePendingImages(db, storage, { now: NOW });

		expect(result).toEqual({ deleted: 2 });
		expect(storage.deleteObject).toHaveBeenCalledTimes(2);
		expect(storage.deleteObject).toHaveBeenCalledWith(staleKey);
		expect(storage.deleteObject).toHaveBeenCalledWith('users/owner-1/images/removed/original');

		const remainingItems = await db.select().from(items);
		expect(remainingItems.map((item) => item.id).sort()).toEqual([
			'failed',
			'processing',
			'ready',
			'recent'
		]);
		const remainingImages = await db.select().from(images);
		expect(remainingImages.map((image) => image.itemId).sort()).toEqual([
			'failed',
			'processing',
			'ready',
			'recent'
		]);
	});

	it('rolls the row back when deleting the object fails, so the next pass can retry', async () => {
		const { db, storage } = await setup();
		await seed(db, { id: 'stale', createdAt: OLD });
		storage.deleteObject
			.mockRejectedValueOnce(new Error('storage unavailable'))
			.mockResolvedValueOnce(undefined);

		await expect(cleanupStalePendingImages(db, storage, { now: NOW })).rejects.toThrow(
			'storage unavailable'
		);
		expect(await db.select().from(items)).toHaveLength(1);
		expect(await db.select().from(images)).toHaveLength(1);

		expect(await cleanupStalePendingImages(db, storage, { now: NOW })).toEqual({ deleted: 1 });
		expect(await db.select().from(items)).toEqual([]);
		expect(await db.select().from(images)).toEqual([]);
	});
});
