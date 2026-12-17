import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { testImageFactory } from '../../../tests/factories/image';
import { testItemFactory } from '../../../tests/factories/item';
import { testUserFactory } from '../../../tests/factories/user';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { images, items } from './db/schema';
import {
	ImageUploadConflictError,
	imageOriginalKey,
	ImageUploads,
	listImageStatuses
} from './images';
import { ItemRepository } from './items';

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

async function setup() {
	const connection = await createDatabase({ driver: 'pglite' });
	close = connection.close;

	const alice = testUserFactory.build({ name: 'Alice', email: 'alice@example.com' });
	const bob = testUserFactory.build({ name: 'Bob', email: 'bob@example.com' });
	await connection.db.insert(user).values([
		{ id: 'alice', name: alice.name, email: alice.email },
		{ id: 'bob', name: bob.name, email: bob.email }
	]);

	const storage = {
		createUploadUrl: vi.fn(
			async (key: string) => `https://storage.example/packrat/${key}?X-Amz-Signature=test`
		)
	};

	return {
		db: connection.db,
		storage,
		uploads: new ImageUploads(connection.db, storage),
		aliceId: 'alice',
		bobId: 'bob'
	};
}

describe('image uploads', () => {
	it('creates a pending item and image with a pinned presigned PUT URL', async () => {
		const { db, storage, uploads, aliceId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 4096,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};

		const result = await uploads.create(aliceId, input);

		expect(result.item).toMatchObject({
			ownerId: aliceId,
			kind: 'image',
			title: 'harbour.png',
			description: null,
			deletedAt: null
		});
		expect(result.image).toMatchObject({
			itemId: result.item.id,
			originalKey: imageOriginalKey(aliceId, result.item.id),
			originalFilename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 4096,
			uploadKey: input.uploadKey,
			status: 'pending',
			error: null
		});
		expect(result.upload).toEqual({
			url: `https://storage.example/packrat/${result.image.originalKey}?X-Amz-Signature=test`,
			contentType: 'image/png',
			expiresInSeconds: 300
		});
		expect(storage.createUploadUrl).toHaveBeenCalledExactlyOnceWith(result.image.originalKey, {
			contentType: 'image/png',
			contentLength: 4096,
			expiresInSeconds: 300
		});

		const storedItems = await db.select().from(items).where(eq(items.id, result.item.id));
		const storedImages = await db.select().from(images).where(eq(images.itemId, result.item.id));
		expect(storedItems).toEqual([result.item]);
		expect(storedImages).toEqual([result.image]);
	});

	it('keeps uploads of the same filename apart for each owner', async () => {
		const { db, uploads, aliceId, bobId } = await setup();
		const metadata = { filename: 'harbour.png', contentType: 'image/png', byteSize: 1024 };

		const aliceUpload = await uploads.create(aliceId, {
			...metadata,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		});
		const bobUpload = await uploads.create(bobId, {
			...metadata,
			uploadKey: '22222222-2222-4222-8222-222222222222'
		});

		expect(aliceUpload.item.id).not.toBe(bobUpload.item.id);
		expect(aliceUpload.image.originalKey).toMatch(/^users\/alice\/images\//);
		expect(bobUpload.image.originalKey).toMatch(/^users\/bob\/images\//);

		const itemsRepository = new ItemRepository(db);
		expect(await itemsRepository.get(bobId, aliceUpload.item.id)).toBeNull();
		expect(await listImageStatuses(db, bobId, [aliceUpload.item.id])).toEqual({});
		expect(await listImageStatuses(db, aliceId, [aliceUpload.item.id])).toEqual({
			[aliceUpload.item.id]: 'pending'
		});
	});

	it('rolls back the item when the image row violates the size invariant', async () => {
		const { db, uploads, aliceId } = await setup();

		await expect(
			uploads.create(aliceId, {
				filename: 'empty.png',
				contentType: 'image/png',
				byteSize: 0,
				uploadKey: '11111111-1111-4111-8111-111111111111'
			})
		).rejects.toThrow();
		expect(await db.select().from(items)).toEqual([]);
		expect(await db.select().from(images)).toEqual([]);
	});

	it('refreshes an upload URL only for the owner and only while pending', async () => {
		const { db, storage, uploads, aliceId, bobId } = await setup();
		const created = await uploads.create(aliceId, {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		});
		storage.createUploadUrl.mockClear();

		expect(await uploads.refreshUpload(aliceId, created.item.id)).toEqual({
			url: `https://storage.example/packrat/${created.image.originalKey}?X-Amz-Signature=test`,
			contentType: 'image/png',
			expiresInSeconds: 300
		});
		expect(storage.createUploadUrl).toHaveBeenCalledExactlyOnceWith(created.image.originalKey, {
			contentType: 'image/png',
			contentLength: 1024,
			expiresInSeconds: 300
		});

		expect(await uploads.refreshUpload(bobId, created.item.id)).toBeNull();
		await db.update(items).set({ deletedAt: new Date('2026-01-01T00:00:00.000Z') });
		expect(await uploads.refreshUpload(aliceId, created.item.id)).toBeNull();
		await db.update(items).set({ deletedAt: null });
		await db.update(images).set({ status: 'ready' });
		expect(await uploads.refreshUpload(aliceId, created.item.id)).toBeNull();
	});

	it('deletes the image row when its item is deleted', async () => {
		const { db, uploads, aliceId } = await setup();
		const created = await uploads.create(aliceId, {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		});

		await db.delete(items).where(eq(items.id, created.item.id));

		expect(await db.select().from(images)).toEqual([]);
	});

	it('reuses the pending row when the same upload key is retried', async () => {
		const { db, storage, uploads, aliceId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};

		const first = await uploads.create(aliceId, input);
		const retried = await uploads.create(aliceId, input);

		expect(retried.item.id).toBe(first.item.id);
		expect(retried.image.itemId).toBe(first.image.itemId);
		expect(retried.upload).toEqual(first.upload);
		expect(storage.createUploadUrl).toHaveBeenCalledTimes(2);
		expect(storage.createUploadUrl).toHaveBeenNthCalledWith(2, first.image.originalKey, {
			contentType: 'image/png',
			contentLength: 1024,
			expiresInSeconds: 300
		});
		expect(await db.select().from(items)).toHaveLength(1);
		expect(await db.select().from(images)).toHaveLength(1);
	});

	it('rejects an upload key that another owner already used', async () => {
		const { db, uploads, aliceId, bobId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};

		await uploads.create(aliceId, input);

		await expect(uploads.create(bobId, input)).rejects.toThrow(ImageUploadConflictError);
		const stored = await db.select().from(items);
		expect(stored).toHaveLength(1);
		expect(stored[0]?.ownerId).toBe(aliceId);
	});

	it('rejects resuming an upload that is no longer pending', async () => {
		const { db, uploads, aliceId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};
		await uploads.create(aliceId, input);
		await db.update(images).set({ status: 'processing' });

		await expect(uploads.create(aliceId, input)).rejects.toThrow(ImageUploadConflictError);
	});

	it('leaves no rows behind when signing the upload URL fails, so a retry creates one item', async () => {
		const { db, storage, uploads, aliceId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};
		storage.createUploadUrl.mockRejectedValueOnce(new Error('signing unavailable'));

		await expect(uploads.create(aliceId, input)).rejects.toThrow('signing unavailable');
		expect(await db.select().from(items)).toEqual([]);
		expect(await db.select().from(images)).toEqual([]);

		const created = await uploads.create(aliceId, input);
		expect(created.item.title).toBe('harbour.png');
		expect(await db.select().from(items)).toHaveLength(1);
	});

	it('reports a clear conflict when retrying an upload whose item was removed', async () => {
		const { db, uploads, aliceId } = await setup();
		const input = {
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: '11111111-1111-4111-8111-111111111111'
		};
		await uploads.create(aliceId, input);
		await db.update(items).set({ deletedAt: new Date('2026-01-01T00:00:00.000Z') });

		await expect(uploads.create(aliceId, input)).rejects.toThrow(
			'That upload was removed. Add the file again.'
		);
		expect(await db.select().from(items)).toHaveLength(1);
	});
});

describe('discardPending', () => {
	const input = {
		filename: 'harbour.png',
		contentType: 'image/png',
		byteSize: 1024,
		uploadKey: '11111111-1111-4111-8111-111111111111'
	};

	it('deletes a pending upload only for its owner', async () => {
		const { db, uploads, aliceId, bobId } = await setup();
		const created = await uploads.create(aliceId, input);

		expect(await uploads.discardPending(bobId, created.item.id)).toBe(false);
		expect(await db.select().from(items)).toHaveLength(1);

		expect(await uploads.discardPending(aliceId, created.item.id)).toBe(true);
		expect(await db.select().from(items)).toEqual([]);
		expect(await db.select().from(images)).toEqual([]);
		expect(await uploads.discardPending(aliceId, created.item.id)).toBe(false);
	});

	it('keeps uploads that already moved past pending', async () => {
		const { db, uploads, aliceId } = await setup();
		const created = await uploads.create(aliceId, input);
		await db.update(images).set({ status: 'ready' });

		expect(await uploads.discardPending(aliceId, created.item.id)).toBe(false);
		expect(await uploads.discardPending(aliceId, 'missing')).toBe(false);
		expect(await db.select().from(items)).toHaveLength(1);
		expect(await db.select().from(images)).toHaveLength(1);
	});

	it('keeps an upload that is already processing', async () => {
		const { db, uploads, aliceId } = await setup();
		const created = await uploads.create(aliceId, input);
		await db.update(images).set({ status: 'processing' });

		expect(await uploads.discardPending(aliceId, created.item.id)).toBe(false);
		expect(await db.select().from(items)).toHaveLength(1);
		expect(await db.select().from(images)).toHaveLength(1);
	});

	it('keeps a soft-deleted upload', async () => {
		const { db, uploads, aliceId } = await setup();
		const created = await uploads.create(aliceId, input);
		await db.update(items).set({ deletedAt: new Date('2026-01-01T00:00:00.000Z') });

		expect(await uploads.discardPending(aliceId, created.item.id)).toBe(false);
		expect(await db.select().from(items)).toHaveLength(1);
	});
});

describe('listImageStatuses', () => {
	it('reports statuses only for the owner and ignores items without images', async () => {
		const { db, aliceId, bobId } = await setup();
		const pending = testItemFactory.build({ id: 'image-1', ownerId: aliceId });
		const ready = testItemFactory.build({ id: 'image-2', ownerId: aliceId });
		const note = testItemFactory.build({ id: 'note-1', ownerId: aliceId, kind: 'note' });
		const bobImage = testItemFactory.build({ id: 'image-bob', ownerId: bobId });
		await db.insert(items).values([pending, ready, note, bobImage]);
		await db
			.insert(images)
			.values([
				testImageFactory.build({ itemId: pending.id }),
				testImageFactory.build({ itemId: ready.id, status: 'ready' }),
				testImageFactory.build({ itemId: bobImage.id, status: 'failed', error: 'boom' })
			]);

		expect(await listImageStatuses(db, aliceId, [pending.id, ready.id, note.id])).toEqual({
			[pending.id]: 'pending',
			[ready.id]: 'ready'
		});
		expect(await listImageStatuses(db, bobId, [pending.id])).toEqual({});
	});
});
