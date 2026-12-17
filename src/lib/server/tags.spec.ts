import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { testTagFactory } from '../../../tests/factories/tag';
import { testTagAliasFactory } from '../../../tests/factories/tag-alias';
import { testUserFactory } from '../../../tests/factories/user';
import { user } from './db/auth.schema';
import { createDatabase } from './db/factory';
import { tagAliases, tagNames, tags, type Tag } from './db/schema';
import { TagNameConflictError, TagRepository } from './tags';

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
		repository: new TagRepository(connection.db),
		aliceId: 'alice',
		bobId: 'bob'
	};
}

describe('tag repository', () => {
	it('creates normalized tags and scopes names to the owner', async () => {
		const { repository, aliceId, bobId } = await setup();
		const newYork = await repository.createTag(aliceId, {
			name: '  #New   York  ',
			description: 'Visits'
		});
		const aliceCats = await repository.createTag(aliceId, { name: 'cats' });
		const bobCats = await repository.createTag(bobId, { name: 'Cats' });

		expect(newYork).toMatchObject({
			ownerId: aliceId,
			name: 'New York',
			slug: 'new-york',
			description: 'Visits'
		});
		expect(aliceCats).toMatchObject({ ownerId: aliceId, name: 'cats', slug: 'cats' });
		expect(bobCats).toMatchObject({ ownerId: bobId, name: 'Cats', slug: 'cats' });
		expect(await repository.resolveTagName(aliceId, 'new york')).toEqual(newYork);
		expect(await repository.resolveTagName(bobId, 'new york')).toBeNull();
		expect(await repository.resolveTagName(aliceId, 'CATS')).toMatchObject({
			id: aliceCats.id
		});
		expect(await repository.resolveTagName(bobId, ' cats ')).toMatchObject({ id: bobCats.id });
	});

	it('rejects collisions between tag names case-insensitively with the conflicting tag', async () => {
		const { repository, aliceId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });

		const error = await repository
			.createTag(aliceId, { name: ' # CATS ' })
			.catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(TagNameConflictError);
		expect(error).toMatchObject({
			code: 'TAG_NAME_CONFLICT',
			attemptedName: 'CATS',
			conflictingTag: { id: cats.id, name: 'Cats' }
		});
	});

	it('rejects alias collisions against names and aliases across tags', async () => {
		const { db, repository, aliceId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });
		const dogs = await repository.createTag(aliceId, { name: 'Dogs' });

		const kittens = await repository.addAlias(aliceId, cats.id, 'Kittens');
		if (!kittens) throw new Error('Expected an alias');

		await expect(repository.addAlias(aliceId, dogs.id, ' kITTENS ')).rejects.toMatchObject({
			attemptedName: 'kITTENS',
			conflictingTag: { id: cats.id, name: 'Cats' }
		});
		await expect(repository.addAlias(aliceId, dogs.id, 'CATS')).rejects.toMatchObject({
			conflictingTag: { id: cats.id, name: 'Cats' }
		});
		await expect(repository.createTag(aliceId, { name: 'kittens' })).rejects.toBeInstanceOf(
			TagNameConflictError
		);
		await expect(repository.addAlias(aliceId, cats.id, 'Kittens')).rejects.toBeInstanceOf(
			TagNameConflictError
		);
		await expect(repository.renameTag(aliceId, dogs.id, ' CATS ')).rejects.toMatchObject({
			conflictingTag: { id: cats.id, name: 'Cats' }
		});

		expect(await db.select().from(tagAliases)).toHaveLength(1);
		expect((await repository.resolveTagName(aliceId, 'Dogs'))?.id).toBe(dogs.id);
	});

	it('enforces name uniqueness in the database per owner', async () => {
		const { db, aliceId, bobId } = await setup();
		const aliceTag = testTagFactory.build({ ownerId: aliceId, name: 'Cats', slug: 'cats' });
		const bobTag = testTagFactory.build({ ownerId: bobId, name: 'Cats', slug: 'cats' });
		const dupAliceTag = testTagFactory.build({
			ownerId: aliceId,
			name: 'Other',
			slug: 'other'
		});
		await db.insert(tags).values([aliceTag, bobTag, dupAliceTag]);

		await db.insert(tagNames).values([
			{
				id: 'alice-name',
				ownerId: aliceId,
				normalizedName: 'cats',
				tagId: aliceTag.id,
				isPrimary: true
			},
			{ id: 'bob-name', ownerId: bobId, normalizedName: 'cats', tagId: bobTag.id, isPrimary: true }
		]);

		await expect(
			db.insert(tagNames).values({
				id: 'alice-alias',
				ownerId: aliceId,
				normalizedName: 'cats',
				tagId: dupAliceTag.id,
				isPrimary: false
			})
		).rejects.toThrow();
		await expect(
			db.insert(tagNames).values({
				id: 'alice-second-primary',
				ownerId: aliceId,
				normalizedName: 'other',
				tagId: aliceTag.id,
				isPrimary: true
			})
		).rejects.toThrow();
	});

	it('resolves names and aliases with the same normalization', async () => {
		const { repository, aliceId, bobId } = await setup();
		const tag = await repository.createTag(aliceId, { name: 'New York' });
		const alias = await repository.addAlias(aliceId, tag.id, ' # Big   Apple ');
		if (!alias) throw new Error('Expected an alias');

		expect(alias).toMatchObject({ tagId: tag.id, name: 'Big Apple' });
		expect(await repository.resolveTagName(aliceId, 'NEW YORK')).toMatchObject({ id: tag.id });
		expect(await repository.resolveTagName(aliceId, ' big apple ')).toMatchObject({ id: tag.id });
		expect(await repository.resolveTagName(aliceId, '#BIG APPLE')).toMatchObject({ id: tag.id });
		expect(await repository.resolveTagName(aliceId, 'missing')).toBeNull();
		expect(await repository.resolveTagName(bobId, 'New York')).toBeNull();
		expect(await repository.resolveTagName(aliceId, ' # ')).toBeNull();
	});

	it('removes an alias and frees its name without affecting the tag', async () => {
		const { db, repository, aliceId, bobId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });
		const alias = await repository.addAlias(aliceId, cats.id, 'Kittens');
		if (!alias) throw new Error('Expected an alias');

		expect(await repository.removeAlias(bobId, cats.id, alias.id)).toBe(false);
		expect(await repository.removeAlias(aliceId, cats.id, 'missing')).toBe(false);
		expect(await repository.removeAlias(aliceId, cats.id, alias.id)).toBe(true);
		expect(await repository.removeAlias(aliceId, cats.id, alias.id)).toBe(false);
		expect(await db.select().from(tagAliases)).toEqual([]);
		expect(await repository.resolveTagName(aliceId, 'Kittens')).toBeNull();
		expect(await repository.resolveTagName(aliceId, 'Cats')).toMatchObject({ id: cats.id });

		const dogs = await repository.createTag(aliceId, { name: 'Kittens' });
		expect(dogs.name).toBe('Kittens');
	});

	it('rejects adding an alias to another owner tag', async () => {
		const { repository, aliceId, bobId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });

		expect(await repository.addAlias(bobId, cats.id, 'Bob cats')).toBeNull();
	});

	it('renames a tag, updates its slug, and does not alias the old name', async () => {
		const { db, repository, aliceId } = await setup();
		const past = new Date('2026-01-01T00:00:00.000Z');
		const tag = await repository.createTag(aliceId, { name: 'New York' });
		const alias = await repository.addAlias(aliceId, tag.id, 'NYC');
		if (!alias) throw new Error('Expected an alias');
		await db.update(tags).set({ updatedAt: past }).where(eq(tags.id, tag.id));

		const renamed = await repository.renameTag(aliceId, tag.id, ' # New  York City ');
		expect(renamed).toMatchObject({ id: tag.id, name: 'New York City', slug: 'new-york-city' });
		expect(renamed!.updatedAt.getTime()).toBeGreaterThan(past.getTime());
		expect(await repository.resolveTagName(aliceId, 'New York')).toBeNull();
		expect(await repository.resolveTagName(aliceId, 'New York City')).toMatchObject({
			id: tag.id
		});
		expect(await repository.resolveTagName(aliceId, 'NYC')).toMatchObject({ id: tag.id });

		const recased = await repository.renameTag(aliceId, tag.id, 'new york city');
		expect(recased).toMatchObject({ name: 'new york city', slug: 'new-york-city' });
	});

	it('disambiguates slugs within an owner and on rename', async () => {
		const { repository, aliceId, bobId } = await setup();
		const goBang = await repository.createTag(aliceId, { name: 'Go!' });
		const golang = await repository.createTag(aliceId, { name: 'Golang' });
		const bobGoBang = await repository.createTag(bobId, { name: 'Go!' });

		expect(goBang.slug).toBe('go');
		expect(golang.slug).toBe('golang');
		expect(bobGoBang.slug).toBe('go');

		const renamed = await repository.renameTag(aliceId, golang.id, 'Go?');
		expect(renamed).toMatchObject({ name: 'Go?', slug: 'go-2' });

		const recased = await repository.renameTag(aliceId, goBang.id, 'GO!');
		expect(recased).toMatchObject({ name: 'GO!', slug: 'go' });
	});

	it('allocates slugs past many same-base collisions', async () => {
		const { repository, aliceId } = await setup();
		const names = ['X+', 'X-', 'X!', 'X?', 'X=', 'X@', 'X*', 'X&', 'X^', 'X%'];
		const created: Tag[] = [];
		for (const name of names) {
			created.push(await repository.createTag(aliceId, { name }));
		}

		expect(created.map((tag) => tag.slug)).toEqual([
			'x',
			'x-2',
			'x-3',
			'x-4',
			'x-5',
			'x-6',
			'x-7',
			'x-8',
			'x-9',
			'x-10'
		]);
	});

	it('renames a tag row that was inserted without a primary name entry', async () => {
		const { db, repository, aliceId } = await setup();
		const raw = testTagFactory.build({ ownerId: aliceId, name: 'Raw', slug: 'raw' });
		await db.insert(tags).values(raw);

		const renamed = await repository.renameTag(aliceId, raw.id, 'Renamed');
		expect(renamed).toMatchObject({ id: raw.id, name: 'Renamed', slug: 'renamed' });
		expect(await repository.resolveTagName(aliceId, 'Renamed')).toMatchObject({ id: raw.id });
		expect(await repository.resolveTagName(aliceId, 'Raw')).toBeNull();
	});

	it('keeps tags unchanged when a rename conflicts or the owner does not match', async () => {
		const { repository, aliceId, bobId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });
		const dogs = await repository.createTag(aliceId, { name: 'Dogs' });

		await expect(repository.renameTag(aliceId, dogs.id, 'Cats')).rejects.toBeInstanceOf(
			TagNameConflictError
		);
		expect(await repository.resolveTagName(aliceId, 'Dogs')).toMatchObject({ id: dogs.id });
		expect(await repository.resolveTagName(aliceId, 'Cats')).toMatchObject({ id: cats.id });

		expect(await repository.renameTag(bobId, dogs.id, 'Bob dogs')).toBeNull();
		expect(await repository.resolveTagName(aliceId, 'Dogs')).toMatchObject({ id: dogs.id });
	});

	it('sets and clears descriptions only for the owner', async () => {
		const { repository, aliceId, bobId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });

		const described = await repository.setTagDescription(aliceId, cats.id, 'Feline friends');
		expect(described).toMatchObject({ id: cats.id, description: 'Feline friends' });
		expect(described!.updatedAt.getTime()).toBeGreaterThanOrEqual(cats.updatedAt.getTime());
		expect(await repository.setTagDescription(bobId, cats.id, 'Hijacked')).toBeNull();
		expect((await repository.resolveTagName(aliceId, 'Cats'))?.description).toBe('Feline friends');

		const cleared = await repository.setTagDescription(aliceId, cats.id, null);
		expect(cleared?.description).toBeNull();
	});

	it('deletes a tag and cascades aliases and names', async () => {
		const { db, repository, aliceId, bobId } = await setup();
		const cats = await repository.createTag(aliceId, { name: 'Cats' });
		await repository.addAlias(aliceId, cats.id, 'Kittens');
		await repository.addAlias(aliceId, cats.id, 'Felines');

		expect(await repository.deleteTag(bobId, cats.id)).toBe(false);
		expect(await db.select().from(tags)).toHaveLength(1);

		expect(await repository.deleteTag(aliceId, cats.id)).toBe(true);
		expect(await db.select().from(tags)).toEqual([]);
		expect(await db.select().from(tagAliases)).toEqual([]);
		expect(await db.select().from(tagNames)).toEqual([]);
		expect(await repository.resolveTagName(aliceId, 'Cats')).toBeNull();
		expect(await repository.deleteTag(aliceId, cats.id)).toBe(false);

		const recreated = await repository.createTag(aliceId, { name: 'Cats' });
		expect(recreated.name).toBe('Cats');
	});

	it('searches names and aliases by prefix and reports which name matched', async () => {
		const { repository, aliceId, bobId } = await setup();
		const newYork = await repository.createTag(aliceId, { name: 'New York' });
		await repository.addAlias(aliceId, newYork.id, 'New Amsterdam');
		await repository.addAlias(aliceId, newYork.id, 'NYC');
		const cats = await repository.createTag(aliceId, { name: 'Cats' });
		await repository.addAlias(aliceId, cats.id, 'kittens');
		const newark = await repository.createTag(aliceId, { name: 'Newark' });
		await repository.createTag(bobId, { name: 'New Mexico' });

		const newMatches = await repository.searchTagNames(aliceId, ' #NEW ');
		expect(newMatches.map(({ tag, matchedName, kind }) => [tag.id, matchedName, kind])).toEqual([
			[newYork.id, 'New York', 'name'],
			[newark.id, 'Newark', 'name'],
			[newYork.id, 'New Amsterdam', 'alias']
		]);
		expect(newMatches.every(({ tag }) => tag.ownerId === aliceId)).toBe(true);

		const aliasMatches = await repository.searchTagNames(aliceId, 'kit');
		expect(aliasMatches).toMatchObject([
			{ tag: { id: cats.id }, matchedName: 'kittens', kind: 'alias' }
		]);

		const limited = await repository.searchTagNames(aliceId, 'new', 1);
		expect(limited).toHaveLength(1);
		expect(limited[0]?.matchedName).toBe('New York');

		expect(await repository.searchTagNames(aliceId, 'new mex')).toEqual([]);
		expect(await repository.searchTagNames(aliceId, ' # ')).toEqual([]);
	});

	it('treats LIKE wildcards in a prefix literally and validates the limit', async () => {
		const { repository, aliceId } = await setup();
		const cotton = await repository.createTag(aliceId, { name: '100% Cotton' });
		await repository.createTag(aliceId, { name: '1000 Threads' });
		await repository.addAlias(aliceId, cotton.id, 'under_score');

		const percent = await repository.searchTagNames(aliceId, '100%');
		expect(percent).toMatchObject([
			{ tag: { id: cotton.id }, matchedName: '100% Cotton', kind: 'name' }
		]);
		const underscore = await repository.searchTagNames(aliceId, 'under_');
		expect(underscore).toMatchObject([{ matchedName: 'under_score', kind: 'alias' }]);

		await expect(repository.searchTagNames(aliceId, 'a', 0)).rejects.toThrow(
			'Tag search limit must be a positive integer'
		);
	});

	it('round-trips rows built with fishery factories', async () => {
		const { db, aliceId } = await setup();
		const tag = testTagFactory.build({ ownerId: aliceId });
		await db.insert(tags).values(tag);
		const alias = testTagAliasFactory.build({ tagId: tag.id });
		await db.insert(tagAliases).values(alias);

		const storedTag = await db.select().from(tags).where(eq(tags.id, tag.id));
		const storedAlias = await db.select().from(tagAliases).where(eq(tagAliases.id, alias.id));
		expect(storedTag[0]).toMatchObject({ id: tag.id, ownerId: aliceId });
		expect(storedAlias[0]).toMatchObject({ id: alias.id, tagId: tag.id });
	});
});
