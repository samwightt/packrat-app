import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { testItemFactory } from '../../../tests/factories/item';
import { testNoteFactory } from '../../../tests/factories/note';
import { testUserFactory } from '../../../tests/factories/user';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { items, notes } from './db/schema';
import { ItemRepository } from './items';
import { NoteRepository } from './notes';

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
		repository: new NoteRepository(connection.db),
		aliceId: 'alice',
		bobId: 'bob'
	};
}

describe('note repository', () => {
	it('creates the item and note rows together', async () => {
		const { repository, aliceId } = await setup();
		const created = await repository.create(aliceId, {
			title: 'Groceries',
			body: 'Milk and eggs'
		});

		expect(created.item).toMatchObject({
			ownerId: aliceId,
			kind: 'note',
			title: 'Groceries',
			description: null,
			deletedAt: null
		});
		expect(created.item.id).toBeTruthy();
		expect(created.note).toEqual({
			itemId: created.item.id,
			bodyText: 'Milk and eggs'
		});
		expect(await repository.get(aliceId, created.item.id)).toEqual(created);
	});

	it('defaults title to null and body to an empty string', async () => {
		const { repository, aliceId } = await setup();
		const created = await repository.create(aliceId, {});

		expect(created.item.title).toBeNull();
		expect(created.note.bodyText).toBe('');
	});

	it('rolls back the item when inserting the note fails', async () => {
		const { db, repository, aliceId } = await setup();
		await db.execute(
			sql`ALTER TABLE notes ADD CONSTRAINT notes_test_reject_body CHECK (body_text <> 'reject-me')`
		);

		await expect(
			repository.create(aliceId, { title: 'Broken', body: 'reject-me' })
		).rejects.toThrow();

		expect(await db.select().from(items)).toEqual([]);
		expect(await db.select().from(notes)).toEqual([]);
	});

	it('scopes reads and writes to the owner', async () => {
		const { repository, aliceId, bobId } = await setup();
		const created = await repository.create(aliceId, {
			title: 'Private',
			body: 'Alice only'
		});

		expect(await repository.get(bobId, created.item.id)).toBeNull();
		expect(
			await repository.update(bobId, created.item.id, {
				title: 'Hijacked',
				expectedUpdatedAt: created.item.updatedAt
			})
		).toBeNull();
		expect(
			await repository.update(aliceId, 'missing-item', {
				title: 'Missing',
				expectedUpdatedAt: new Date()
			})
		).toBeNull();
		expect(await repository.get(aliceId, created.item.id)).toEqual(created);
	});

	it('hides trashed notes from reads and updates', async () => {
		const { db, repository, aliceId } = await setup();
		const [trashedItem] = await db
			.insert(items)
			.values(
				testItemFactory.build({
					ownerId: aliceId,
					kind: 'note',
					title: 'Trashed',
					deletedAt: new Date('2026-01-01T00:00:00.000Z')
				})
			)
			.returning();
		if (!trashedItem) throw new Error('Expected the inserted item');
		await db.insert(notes).values(testNoteFactory.build({ itemId: trashedItem.id }));

		expect(await repository.get(aliceId, trashedItem.id)).toBeNull();
		expect(
			await repository.update(aliceId, trashedItem.id, {
				title: 'Nope',
				expectedUpdatedAt: trashedItem.updatedAt
			})
		).toBeNull();
	});

	it('returns null for an image item', async () => {
		const { db, repository, aliceId } = await setup();
		const image = await new ItemRepository(db).create(aliceId, {
			kind: 'image',
			title: 'Harbour at dawn'
		});

		expect(await repository.get(aliceId, image.id)).toBeNull();
		expect(
			await repository.update(aliceId, image.id, {
				title: 'Nope',
				expectedUpdatedAt: image.updatedAt
			})
		).toBeNull();
		expect(await new ItemRepository(db).get(aliceId, image.id)).toEqual(image);
	});

	it('updates title or body independently and bumps updated_at', async () => {
		const { repository, aliceId } = await setup();
		const created = await repository.create(aliceId, {
			title: 'Draft',
			body: 'First draft'
		});

		const titleUpdate = await repository.update(aliceId, created.item.id, {
			title: 'Final',
			expectedUpdatedAt: created.item.updatedAt
		});
		if (!titleUpdate || titleUpdate.status !== 'updated') throw new Error('Expected an update');
		expect(titleUpdate.note.item).toMatchObject({ id: created.item.id, title: 'Final' });
		expect(titleUpdate.note.note.bodyText).toBe('First draft');
		expect(titleUpdate.note.item.updatedAt.getTime()).toBeGreaterThan(
			created.item.updatedAt.getTime()
		);

		const bodyUpdate = await repository.update(aliceId, created.item.id, {
			body: 'Second draft',
			expectedUpdatedAt: titleUpdate.note.item.updatedAt
		});
		if (!bodyUpdate || bodyUpdate.status !== 'updated') throw new Error('Expected an update');
		expect(bodyUpdate.note.item.title).toBe('Final');
		expect(bodyUpdate.note.note.bodyText).toBe('Second draft');
		expect(bodyUpdate.note.item.updatedAt.getTime()).toBeGreaterThan(
			titleUpdate.note.item.updatedAt.getTime()
		);

		const touch = await repository.update(aliceId, created.item.id, {
			expectedUpdatedAt: bodyUpdate.note.item.updatedAt
		});
		if (!touch || touch.status !== 'updated') throw new Error('Expected an update');
		expect(touch.note.item.title).toBe('Final');
		expect(touch.note.note.bodyText).toBe('Second draft');
		expect(touch.note.item.updatedAt.getTime()).toBeGreaterThan(
			bodyUpdate.note.item.updatedAt.getTime()
		);
		expect(await repository.get(aliceId, created.item.id)).toEqual(touch.note);
	});

	it('returns a typed conflict instead of overwriting stale edits', async () => {
		const { repository, aliceId } = await setup();
		const created = await repository.create(aliceId, { title: 'Shared', body: 'Base' });

		const first = await repository.update(aliceId, created.item.id, {
			title: 'Tab one',
			body: 'From tab one',
			expectedUpdatedAt: created.item.updatedAt
		});
		if (!first || first.status !== 'updated') throw new Error('Expected an update');

		const stale = await repository.update(aliceId, created.item.id, {
			title: 'Tab two',
			body: 'From tab two',
			expectedUpdatedAt: created.item.updatedAt
		});

		expect(stale).toEqual({ status: 'conflict', current: first.note });
		expect(await repository.get(aliceId, created.item.id)).toEqual(first.note);
	});

	it('deletes the note row when its item is deleted', async () => {
		const { db, repository, aliceId } = await setup();
		const created = await repository.create(aliceId, { title: 'Delete me', body: 'Gone' });

		await db.delete(items).where(eq(items.id, created.item.id));

		expect(await db.select().from(notes)).toEqual([]);
	});
});
