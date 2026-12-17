import { afterEach, describe, expect, it } from 'vite-plus/test';
import { testImageFactory } from '../../../tests/factories/image';
import { testItemFactory } from '../../../tests/factories/item';
import { testUserFactory } from '../../../tests/factories/user';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { images, items } from './db/schema';
import { InvalidItemCursorError } from './items';
import { loadLibraryPage } from './library';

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

	return {
		db: connection.db,
		aliceId: 'alice',
		bobId: 'bob'
	};
}

describe('library page loader', () => {
	it('returns card fields, image statuses, and oldest items in the right order', async () => {
		const { db, aliceId, bobId } = await setup();
		await db.insert(items).values([
			testItemFactory.build({
				id: 'image-pending',
				ownerId: aliceId,
				title: 'Harbour',
				createdAt: new Date('2026-01-05T00:00:00.000Z')
			}),
			testItemFactory.build({
				id: 'note-older',
				ownerId: aliceId,
				kind: 'note',
				title: 'Recipe',
				createdAt: new Date('2026-01-04T00:00:00.000Z')
			}),
			testItemFactory.build({
				id: 'image-ready',
				ownerId: aliceId,
				title: 'Kitchen',
				createdAt: new Date('2026-01-03T00:00:00.000Z')
			}),
			testItemFactory.build({
				id: 'bob-item',
				ownerId: bobId,
				title: 'Bob saved this',
				createdAt: new Date('2026-01-06T00:00:00.000Z')
			})
		]);
		await db
			.insert(images)
			.values([
				testImageFactory.build({ itemId: 'image-pending', uploadKey: 'key-1', status: 'pending' }),
				testImageFactory.build({ itemId: 'image-ready', uploadKey: 'key-2', status: 'ready' }),
				testImageFactory.build({ itemId: 'bob-item', uploadKey: 'key-3', status: 'processing' })
			]);

		expect(await loadLibraryPage(db, aliceId)).toEqual({
			items: [
				{
					id: 'image-pending',
					kind: 'image',
					title: 'Harbour',
					createdAt: '2026-01-05T00:00:00.000Z',
					imageStatus: 'pending'
				},
				{
					id: 'note-older',
					kind: 'note',
					title: 'Recipe',
					createdAt: '2026-01-04T00:00:00.000Z',
					imageStatus: null
				},
				{
					id: 'image-ready',
					kind: 'image',
					title: 'Kitchen',
					createdAt: '2026-01-03T00:00:00.000Z',
					imageStatus: 'ready'
				}
			],
			nextCursor: null
		});
	});

	it('fetches older owner-scoped pages through the cursor', async () => {
		const { db, aliceId, bobId } = await setup();
		await db.insert(items).values(
			Array.from({ length: 25 }, (_, index) =>
				testItemFactory.build({
					id: `item-${String(index + 1).padStart(2, '0')}`,
					ownerId: aliceId,
					createdAt: new Date(Date.UTC(2026, 0, index + 1))
				})
			)
		);
		await db.insert(items).values(
			testItemFactory.build({
				id: 'bob-newest',
				ownerId: bobId,
				createdAt: new Date('2026-02-01T00:00:00.000Z')
			})
		);

		const first = await loadLibraryPage(db, aliceId);
		expect(first.items).toHaveLength(24);
		expect(first.items[0]?.id).toBe('item-25');
		expect(first.items.at(-1)?.id).toBe('item-02');
		expect(first.nextCursor).toBeTruthy();

		const second = await loadLibraryPage(db, aliceId, { cursor: first.nextCursor });
		expect(second.items.map((item) => item.id)).toEqual(['item-01']);
		expect(second.nextCursor).toBeNull();
	});

	it('rejects a malformed cursor', async () => {
		const { db, aliceId } = await setup();

		await expect(loadLibraryPage(db, aliceId, { cursor: 'not-a-cursor' })).rejects.toBeInstanceOf(
			InvalidItemCursorError
		);
	});
});
