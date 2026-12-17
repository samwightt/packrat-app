import { afterEach, describe, expect, it } from 'vite-plus/test';
import { testItemFactory } from '../../../tests/factories/item';
import { testUserFactory } from '../../../tests/factories/user';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { items } from './db/schema';
import { InvalidItemCursorError, ItemRepository } from './items';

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
		repository: new ItemRepository(connection.db),
		aliceId: 'alice',
		bobId: 'bob'
	};
}

describe('item repository', () => {
	it('scopes reads and writes to the owner', async () => {
		const { repository, aliceId, bobId } = await setup();
		const created = await repository.create(aliceId, {
			kind: 'image',
			title: 'Harbour at dawn',
			description: 'Ferry crossing'
		});
		await repository.create(bobId, { kind: 'note', title: "Bob's note" });

		expect(created).toMatchObject({
			ownerId: aliceId,
			kind: 'image',
			title: 'Harbour at dawn',
			description: 'Ferry crossing',
			deletedAt: null
		});
		expect(created.id).toBeTruthy();
		expect(await repository.get(aliceId, created.id)).toEqual(created);
		expect(await repository.get(bobId, created.id)).toBeNull();
		expect(await repository.get(aliceId, 'missing-item')).toBeNull();

		const listed = await repository.list(aliceId);
		expect(listed.items.map((item) => item.id)).toEqual([created.id]);
		expect(listed.nextCursor).toBeNull();
	});

	it('excludes trashed items from reads and listings', async () => {
		const { db, repository, aliceId } = await setup();
		const visible = testItemFactory.build({ ownerId: aliceId, title: 'Visible' });
		const trashed = testItemFactory.build({
			ownerId: aliceId,
			title: 'Trashed',
			deletedAt: new Date('2026-01-01T00:00:00.000Z')
		});
		await db.insert(items).values([visible, trashed]);

		expect(await repository.get(aliceId, trashed.id)).toBeNull();
		const listed = await repository.list(aliceId);
		expect(listed.items.map((item) => item.id)).toEqual([visible.id]);

		expect(await repository.update(aliceId, trashed.id, { title: 'Nope' })).toBeNull();
	});

	it('paginates newest-first with a cursor', async () => {
		const { db, repository, aliceId } = await setup();
		await db.insert(items).values(
			[1, 2, 3, 4, 5].map((day) =>
				testItemFactory.build({
					id: `item-${day}`,
					ownerId: aliceId,
					createdAt: new Date(`2026-01-0${day}T00:00:00.000Z`)
				})
			)
		);

		const first = await repository.list(aliceId, { limit: 2 });
		expect(first.items.map((item) => item.id)).toEqual(['item-5', 'item-4']);
		expect(first.nextCursor).toBeTruthy();
		expect(first.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(first.nextCursor).not.toContain('item-4');

		const second = await repository.list(aliceId, { limit: 2, cursor: first.nextCursor });
		expect(second.items.map((item) => item.id)).toEqual(['item-3', 'item-2']);

		const third = await repository.list(aliceId, { limit: 2, cursor: second.nextCursor });
		expect(third.items.map((item) => item.id)).toEqual(['item-1']);
		expect(third.nextCursor).toBeNull();
	});

	it('paginates stably when timestamps tie', async () => {
		const { db, repository, aliceId } = await setup();
		const createdAt = new Date('2026-02-01T12:00:00.000Z');
		await db.insert(items).values(
			[1, 2, 3, 4, 5].map((n) =>
				testItemFactory.build({
					id: `tie-${n}`,
					ownerId: aliceId,
					createdAt
				})
			)
		);

		const seen: string[] = [];
		let cursor: string | null = null;
		do {
			const page = await repository.list(aliceId, { limit: 2, cursor });
			seen.push(...page.items.map((item) => item.id));
			cursor = page.nextCursor;
		} while (cursor);

		expect(seen).toEqual(['tie-5', 'tie-4', 'tie-3', 'tie-2', 'tie-1']);
	});

	it('updates title and description and bumps updatedAt', async () => {
		const { db, repository, aliceId, bobId } = await setup();
		const past = new Date('2026-01-01T00:00:00.000Z');
		const [existing] = await db
			.insert(items)
			.values(testItemFactory.build({ ownerId: aliceId, updatedAt: past }))
			.returning();
		if (!existing) throw new Error('Expected the inserted item');

		const updated = await repository.update(aliceId, existing.id, {
			title: 'New title',
			description: 'New description'
		});
		if (!updated) throw new Error('Expected the updated item');

		expect(updated).toMatchObject({
			id: existing.id,
			title: 'New title',
			description: 'New description'
		});
		expect(updated.updatedAt.getTime()).toBeGreaterThan(past.getTime());

		expect(await repository.update(bobId, existing.id, { title: 'Hijacked' })).toBeNull();
		expect(await repository.get(aliceId, existing.id)).toMatchObject({ title: 'New title' });
	});

	it('rejects malformed cursors with a typed error', async () => {
		const { repository, aliceId } = await setup();
		const malformed = [
			'not-a-cursor',
			Buffer.from('not json').toString('base64url'),
			Buffer.from(JSON.stringify({ createdAt: '2026-01-01T00:00:00.000Z', id: '' })).toString(
				'base64url'
			),
			Buffer.from(JSON.stringify({ createdAt: 'not-a-date', id: 'item-1' })).toString('base64url')
		];

		for (const cursor of malformed) {
			await expect(repository.list(aliceId, { cursor })).rejects.toBeInstanceOf(
				InvalidItemCursorError
			);
		}
	});
});
