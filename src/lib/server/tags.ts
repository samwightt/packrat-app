import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, like, ne, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import * as v from 'valibot';
import {
	normalizeTagName,
	slugifyTagName,
	tagNameSchema,
	type NormalizedTagName
} from '../validation/tags';
import type { Database } from './db/factory';
import { tagAliases, tagNames, tagParents, tags, type Tag, type TagAlias } from './db/schema';

export type { Tag, TagAlias } from './db/schema';
export type TagReference = Pick<Tag, 'id' | 'name'>;

export const DEFAULT_TAG_SEARCH_LIMIT = 20;
export const MAX_TAG_SEARCH_LIMIT = 100;

const MAX_SLUG_ATTEMPTS = 8;

export class TagNameConflictError extends Error {
	readonly code = 'TAG_NAME_CONFLICT';

	constructor(
		readonly attemptedName: string,
		readonly conflictingTag: { id: string; name: string; slug: string }
	) {
		super(`The name "${attemptedName}" is already used by the tag "${conflictingTag.name}".`);
		this.name = 'TagNameConflictError';
	}
}

export class TagNotFoundError extends Error {
	readonly code = 'TAG_NOT_FOUND';

	constructor(readonly tagIds: string[]) {
		super(`Tag not found: ${tagIds.join(', ')}`);
		this.name = 'TagNotFoundError';
	}
}

export class TagCycleError extends Error {
	readonly code = 'TAG_CYCLE';

	/**
	 * The cycle the new edge would close, starting and ending at the child tag.
	 * For a tag parented to itself this is `[tag, tag]`.
	 */
	constructor(readonly path: TagReference[]) {
		const isSelfParent = path.length === 2 && path[0]?.id === path[1]?.id;
		super(
			isSelfParent
				? 'A tag cannot be its own parent.'
				: `Adding this parent would create a cycle: ${path.map((tag) => tag.name).join(' → ')}.`
		);
		this.name = 'TagCycleError';
	}
}

export interface TagNameMatch {
	tag: Tag;
	/** The tag name or alias that matched the prefix, with its display casing. */
	matchedName: string;
	kind: 'name' | 'alias';
}

interface NameConflict {
	id: string;
	name: string;
	slug: string;
	isPrimary: boolean;
}

function requireTagName(raw: string): NormalizedTagName {
	return v.parse(tagNameSchema, raw);
}

function normalizeSearchLimit(limit: number): number {
	if (!Number.isInteger(limit) || limit < 1) {
		throw new Error('Tag search limit must be a positive integer');
	}

	return Math.min(limit, MAX_TAG_SEARCH_LIMIT);
}

function escapeLike(value: string): string {
	return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function isUniqueViolation(error: unknown): boolean {
	if (typeof error !== 'object' || error === null) return false;
	const record = error as { code?: unknown; cause?: unknown };
	if (record.code === '23505') return true;
	return record.cause !== undefined && record.cause !== error && isUniqueViolation(record.cause);
}

interface QueryResult<T> {
	rows: T[];
}

// PGlite's execute returns a result object while postgres-js returns rows directly.
async function queryRows<T>(db: Database, query: SQL): Promise<T[]> {
	const result = (await db.execute(query)) as T[] | QueryResult<T>;
	return Array.isArray(result) ? result : result.rows;
}

async function getTagReferences(
	db: Database,
	ownerId: string,
	ids: readonly string[]
): Promise<Map<string, TagReference>> {
	const uniqueIds = [...new Set(ids)];
	if (uniqueIds.length === 0) return new Map();

	const rows = await db
		.select({ id: tags.id, name: tags.name })
		.from(tags)
		.where(and(eq(tags.ownerId, ownerId), inArray(tags.id, uniqueIds)));

	return new Map(rows.map((row) => [row.id, row]));
}

async function getOwnedTags(db: Database, ownerId: string, ids: readonly string[]): Promise<Tag[]> {
	const uniqueIds = [...new Set(ids)];
	if (uniqueIds.length === 0) return [];

	return db
		.select()
		.from(tags)
		.where(and(eq(tags.ownerId, ownerId), inArray(tags.id, uniqueIds)))
		.orderBy(asc(tags.name), asc(tags.id));
}

async function findCyclePath(
	db: Database,
	ownerId: string,
	childId: string,
	parentId: string
): Promise<TagReference[] | null> {
	const rows = await queryRows<{ path: string[] }>(
		db,
		sql`WITH RECURSIVE ancestors(id, depth, path) AS (
			SELECT ${parentId}::text, 0, ARRAY[${parentId}::text]
			UNION ALL
			SELECT tp.parent_id, a.depth + 1, a.path || tp.parent_id
			FROM ancestors a
			JOIN tag_parents tp ON tp.child_id = a.id
			JOIN tags t ON t.id = tp.parent_id AND t.owner_id = ${ownerId}
			WHERE NOT (tp.parent_id = ANY(a.path))
		)
		SELECT path FROM ancestors WHERE id = ${childId} ORDER BY depth LIMIT 1`
	);
	const upwardPath = rows[0]?.path;
	if (!upwardPath) return null;

	const references = await getTagReferences(db, ownerId, upwardPath);
	const reference = (id: string): TagReference => {
		const tag = references.get(id);
		if (!tag) throw new Error(`Missing tag "${id}" in cycle path`);
		return tag;
	};

	// upwardPath runs parent → … → child; prepend child to show the full closed cycle.
	return [reference(childId), ...upwardPath.map(reference)];
}

async function findNameConflict(
	db: Database,
	ownerId: string,
	normalizedName: string
): Promise<NameConflict | null> {
	const [row] = await db
		.select({ id: tags.id, name: tags.name, slug: tags.slug, isPrimary: tagNames.isPrimary })
		.from(tagNames)
		.innerJoin(tags, eq(tags.id, tagNames.tagId))
		.where(and(eq(tagNames.ownerId, ownerId), eq(tagNames.normalizedName, normalizedName)))
		.limit(1);

	return row ?? null;
}

async function allocateSlug(
	db: Database,
	ownerId: string,
	baseSlug: string,
	excludeTagId?: string
): Promise<string> {
	const existing = await db
		.select({ slug: tags.slug })
		.from(tags)
		.where(
			and(
				eq(tags.ownerId, ownerId),
				like(tags.slug, `${baseSlug}%`),
				excludeTagId ? ne(tags.id, excludeTagId) : undefined
			)
		);
	const used = new Set(existing.map((row) => row.slug));
	if (!used.has(baseSlug)) return baseSlug;

	let suffix = 2;
	while (used.has(`${baseSlug}-${suffix}`)) suffix++;
	return `${baseSlug}-${suffix}`;
}

export class TagRepository {
	constructor(private readonly db: Database) {}

	async createTag(
		ownerId: string,
		input: { name: string; description?: string | null }
	): Promise<Tag> {
		const normalized = requireTagName(input.name);

		for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
			try {
				return await this.db.transaction(async (tx) => {
					const conflict = await findNameConflict(tx, ownerId, normalized.key);
					if (conflict) throw new TagNameConflictError(normalized.name, conflict);

					const slug = await allocateSlug(tx, ownerId, slugifyTagName(normalized.name));
					const tagId = randomUUID();
					const [created] = await tx
						.insert(tags)
						.values({
							id: tagId,
							ownerId,
							name: normalized.name,
							slug,
							description: input.description ?? null
						})
						.returning();
					await tx.insert(tagNames).values({
						id: randomUUID(),
						ownerId,
						normalizedName: normalized.key,
						tagId,
						isPrimary: true
					});

					if (!created) throw new Error('Failed to create tag');
					return created;
				});
			} catch (error) {
				if (!isUniqueViolation(error)) throw error;
				const conflict = await findNameConflict(this.db, ownerId, normalized.key);
				if (conflict) throw new TagNameConflictError(normalized.name, conflict);
				// Another tag took the candidate slug; retry with the next available suffix.
			}
		}

		throw new Error('Failed to allocate a unique tag slug');
	}

	async renameTag(ownerId: string, tagId: string, name: string): Promise<Tag | null> {
		const normalized = requireTagName(name);

		for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
			try {
				return await this.db.transaction(async (tx) => {
					const [existing] = await tx
						.select()
						.from(tags)
						.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
						.limit(1);
					if (!existing) return null;

					const conflict = await findNameConflict(tx, ownerId, normalized.key);
					if (conflict && !(conflict.id === tagId && conflict.isPrimary)) {
						throw new TagNameConflictError(normalized.name, conflict);
					}

					const [primaryName] = await tx
						.select({ id: tagNames.id })
						.from(tagNames)
						.where(
							and(
								eq(tagNames.ownerId, ownerId),
								eq(tagNames.tagId, tagId),
								eq(tagNames.isPrimary, true)
							)
						)
						.limit(1);
					if (primaryName) {
						await tx
							.update(tagNames)
							.set({ normalizedName: normalized.key })
							.where(eq(tagNames.id, primaryName.id));
					} else {
						await tx.insert(tagNames).values({
							id: randomUUID(),
							ownerId,
							normalizedName: normalized.key,
							tagId,
							isPrimary: true
						});
					}

					const slug = await allocateSlug(tx, ownerId, slugifyTagName(normalized.name), tagId);
					const [updated] = await tx
						.update(tags)
						.set({ name: normalized.name, slug, updatedAt: new Date() })
						.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
						.returning();

					return updated ?? null;
				});
			} catch (error) {
				if (!isUniqueViolation(error)) throw error;
				const conflict = await findNameConflict(this.db, ownerId, normalized.key);
				if (conflict && !(conflict.id === tagId && conflict.isPrimary)) {
					throw new TagNameConflictError(normalized.name, conflict);
				}
				// Another tag took the candidate slug; retry with the next available suffix.
			}
		}

		throw new Error('Failed to allocate a unique tag slug');
	}

	async setTagDescription(
		ownerId: string,
		tagId: string,
		description: string | null
	): Promise<Tag | null> {
		const [updated] = await this.db
			.update(tags)
			.set({ description, updatedAt: new Date() })
			.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
			.returning();

		return updated ?? null;
	}

	async listTagsWithAliases(ownerId: string): Promise<Array<Tag & { aliases: TagAlias[] }>> {
		const tagRows = await this.db
			.select()
			.from(tags)
			.where(eq(tags.ownerId, ownerId))
			.orderBy(sql`lower(${tags.name})`, asc(tags.name), asc(tags.id));

		if (tagRows.length === 0) return [];

		const aliasRows = await this.db
			.select({
				id: tagAliases.id,
				tagId: tagAliases.tagId,
				name: tagAliases.name
			})
			.from(tagAliases)
			.innerJoin(tags, eq(tags.id, tagAliases.tagId))
			.where(eq(tags.ownerId, ownerId))
			.orderBy(sql`lower(${tagAliases.name})`, asc(tagAliases.name), asc(tagAliases.id));

		const aliasesByTag = new Map<string, TagAlias[]>();
		for (const alias of aliasRows) {
			const aliases = aliasesByTag.get(alias.tagId) ?? [];
			aliases.push(alias);
			aliasesByTag.set(alias.tagId, aliases);
		}

		return tagRows.map((tag) => ({ ...tag, aliases: aliasesByTag.get(tag.id) ?? [] }));
	}

	async getTagBySlug(ownerId: string, slug: string): Promise<Tag | null> {
		const [tag] = await this.db
			.select()
			.from(tags)
			.where(and(eq(tags.ownerId, ownerId), eq(tags.slug, slug)))
			.limit(1);

		return tag ?? null;
	}

	async getAliases(ownerId: string, tagId: string): Promise<TagAlias[]> {
		const rows = await this.db
			.select({
				id: tagAliases.id,
				tagId: tagAliases.tagId,
				name: tagAliases.name
			})
			.from(tagAliases)
			.innerJoin(tags, eq(tags.id, tagAliases.tagId))
			.where(and(eq(tagAliases.tagId, tagId), eq(tags.ownerId, ownerId)))
			.orderBy(sql`lower(${tagAliases.name})`, asc(tagAliases.name), asc(tagAliases.id));

		return rows;
	}

	async deleteTag(ownerId: string, tagId: string): Promise<boolean> {
		const deleted = await this.db
			.delete(tags)
			.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
			.returning({ id: tags.id });

		return deleted.length > 0;
	}

	async addParent(ownerId: string, childId: string, parentId: string): Promise<boolean> {
		return this.db.transaction(async (tx) => {
			// Serialize hierarchy edits per owner so a concurrent addParent cannot pass its
			// cycle check before this transaction commits its edge. The advisory lock is
			// transaction-scoped, so PostgreSQL releases it on commit or rollback.
			await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ownerId}, 0))`);

			const owned = await getTagReferences(tx, ownerId, [childId, parentId]);
			const missing = [...new Set([childId, parentId])].filter((id) => !owned.has(id));
			if (missing.length > 0) throw new TagNotFoundError(missing);

			const child = owned.get(childId)!;
			if (childId === parentId) throw new TagCycleError([child, child]);

			const cyclePath = await findCyclePath(tx, ownerId, childId, parentId);
			if (cyclePath) throw new TagCycleError(cyclePath);

			const inserted = await tx
				.insert(tagParents)
				.values({ childId, parentId })
				.onConflictDoNothing()
				.returning({ childId: tagParents.childId });
			return inserted.length > 0;
		});
	}

	async removeParent(ownerId: string, childId: string, parentId: string): Promise<boolean> {
		return this.db.transaction(async (tx) => {
			const owned = await getTagReferences(tx, ownerId, [childId, parentId]);
			if (!owned.has(childId) || !owned.has(parentId)) return false;

			const deleted = await tx
				.delete(tagParents)
				.where(and(eq(tagParents.childId, childId), eq(tagParents.parentId, parentId)))
				.returning({ childId: tagParents.childId });
			return deleted.length > 0;
		});
	}

	async getParents(ownerId: string, tagId: string): Promise<Tag[]> {
		const child = alias(tags, 'child_tags');
		const parent = alias(tags, 'parent_tags');
		const rows = await this.db
			.select({ parent })
			.from(tagParents)
			.innerJoin(child, eq(child.id, tagParents.childId))
			.innerJoin(parent, eq(parent.id, tagParents.parentId))
			.where(
				and(eq(tagParents.childId, tagId), eq(child.ownerId, ownerId), eq(parent.ownerId, ownerId))
			)
			.orderBy(asc(parent.name), asc(parent.id));

		return rows.map((row) => row.parent);
	}

	async getChildren(ownerId: string, tagId: string): Promise<Tag[]> {
		const child = alias(tags, 'child_tags');
		const parent = alias(tags, 'parent_tags');
		const rows = await this.db
			.select({ child })
			.from(tagParents)
			.innerJoin(parent, eq(parent.id, tagParents.parentId))
			.innerJoin(child, eq(child.id, tagParents.childId))
			.where(
				and(eq(tagParents.parentId, tagId), eq(child.ownerId, ownerId), eq(parent.ownerId, ownerId))
			)
			.orderBy(asc(child.name), asc(child.id));

		return rows.map((row) => row.child);
	}

	async getAncestors(ownerId: string, tagId: string): Promise<Tag[]> {
		const rows = await queryRows<{ id: string }>(
			this.db,
			sql`WITH RECURSIVE owned_edges AS (
				SELECT tp.child_id, tp.parent_id
				FROM tag_parents tp
				JOIN tags child ON child.id = tp.child_id AND child.owner_id = ${ownerId}
				JOIN tags parent ON parent.id = tp.parent_id AND parent.owner_id = ${ownerId}
			), ancestors(id) AS (
				SELECT e.parent_id FROM owned_edges e WHERE e.child_id = ${tagId}
				UNION
				SELECT e.parent_id FROM owned_edges e JOIN ancestors a ON e.child_id = a.id
			)
			SELECT id FROM ancestors`
		);

		return getOwnedTags(
			this.db,
			ownerId,
			rows.map((row) => row.id)
		);
	}

	async getDescendants(ownerId: string, tagId: string): Promise<Tag[]> {
		const rows = await queryRows<{ id: string }>(
			this.db,
			sql`WITH RECURSIVE owned_edges AS (
				SELECT tp.child_id, tp.parent_id
				FROM tag_parents tp
				JOIN tags child ON child.id = tp.child_id AND child.owner_id = ${ownerId}
				JOIN tags parent ON parent.id = tp.parent_id AND parent.owner_id = ${ownerId}
			), descendants(id) AS (
				SELECT e.child_id FROM owned_edges e WHERE e.parent_id = ${tagId}
				UNION
				SELECT e.child_id FROM owned_edges e JOIN descendants d ON e.parent_id = d.id
			)
			SELECT id FROM descendants`
		);

		return getOwnedTags(
			this.db,
			ownerId,
			rows.map((row) => row.id)
		);
	}

	async expandTagIds(ownerId: string, tagIds: readonly string[]): Promise<string[]> {
		const uniqueIds = [...new Set(tagIds)];
		if (uniqueIds.length === 0) return [];

		const idList = sql.join(
			uniqueIds.map((id) => sql`${id}`),
			sql`, `
		);
		const rows = await queryRows<{ id: string }>(
			this.db,
			sql`WITH RECURSIVE expanded(id) AS (
				SELECT id FROM tags WHERE owner_id = ${ownerId} AND id IN (${idList})
				UNION
				SELECT tp.child_id
				FROM tag_parents tp
				JOIN expanded e ON tp.parent_id = e.id
				JOIN tags child ON child.id = tp.child_id AND child.owner_id = ${ownerId}
			)
			SELECT id FROM expanded ORDER BY id`
		);

		return rows.map((row) => row.id);
	}

	async addAlias(ownerId: string, tagId: string, name: string): Promise<TagAlias | null> {
		const normalized = requireTagName(name);

		try {
			return await this.db.transaction(async (tx) => {
				const [tag] = await tx
					.select({ id: tags.id })
					.from(tags)
					.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
					.limit(1);
				if (!tag) return null;

				const conflict = await findNameConflict(tx, ownerId, normalized.key);
				if (conflict) throw new TagNameConflictError(normalized.name, conflict);

				const aliasId = randomUUID();
				const [alias] = await tx
					.insert(tagAliases)
					.values({ id: aliasId, tagId, name: normalized.name })
					.returning();
				await tx.insert(tagNames).values({
					id: randomUUID(),
					ownerId,
					normalizedName: normalized.key,
					tagId,
					isPrimary: false
				});
				await tx
					.update(tags)
					.set({ updatedAt: new Date() })
					.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)));

				if (!alias) throw new Error('Failed to create tag alias');
				return alias;
			});
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
			const conflict = await findNameConflict(this.db, ownerId, normalized.key);
			if (conflict) throw new TagNameConflictError(normalized.name, conflict);
			throw error;
		}
	}

	async removeAlias(ownerId: string, tagId: string, aliasId: string): Promise<boolean> {
		return this.db.transaction(async (tx) => {
			const [alias] = await tx
				.select({ id: tagAliases.id, name: tagAliases.name })
				.from(tagAliases)
				.innerJoin(tags, eq(tags.id, tagAliases.tagId))
				.where(
					and(eq(tagAliases.id, aliasId), eq(tagAliases.tagId, tagId), eq(tags.ownerId, ownerId))
				)
				.limit(1);
			if (!alias) return false;

			await tx.delete(tagAliases).where(eq(tagAliases.id, alias.id));
			await tx
				.delete(tagNames)
				.where(
					and(
						eq(tagNames.ownerId, ownerId),
						eq(tagNames.tagId, tagId),
						eq(tagNames.normalizedName, normalizeTagName(alias.name).key),
						eq(tagNames.isPrimary, false)
					)
				);
			await tx
				.update(tags)
				.set({ updatedAt: new Date() })
				.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)));

			return true;
		});
	}

	async resolveTagName(ownerId: string, name: string): Promise<Tag | null> {
		const normalized = normalizeTagName(name);
		if (!normalized.key) return null;

		const [row] = await this.db
			.select({ tag: tags })
			.from(tagNames)
			.innerJoin(tags, eq(tags.id, tagNames.tagId))
			.where(and(eq(tagNames.ownerId, ownerId), eq(tagNames.normalizedName, normalized.key)))
			.limit(1);

		return row?.tag ?? null;
	}

	async searchTagNames(
		ownerId: string,
		prefix: string,
		limit = DEFAULT_TAG_SEARCH_LIMIT
	): Promise<TagNameMatch[]> {
		const size = normalizeSearchLimit(limit);
		const normalized = normalizeTagName(prefix);
		if (!normalized.key) return [];

		const rows = await this.db
			.select({
				tag: tags,
				normalizedName: tagNames.normalizedName,
				isPrimary: tagNames.isPrimary
			})
			.from(tagNames)
			.innerJoin(tags, eq(tags.id, tagNames.tagId))
			.where(
				and(
					eq(tagNames.ownerId, ownerId),
					like(tagNames.normalizedName, `${escapeLike(normalized.key)}%`)
				)
			)
			.orderBy(desc(tagNames.isPrimary), asc(tagNames.normalizedName))
			.limit(size);

		const aliasTagIds = [...new Set(rows.filter((row) => !row.isPrimary).map((row) => row.tag.id))];
		const aliasesByKey = new Map<string, string>();
		if (aliasTagIds.length > 0) {
			const aliases = await this.db
				.select({ tagId: tagAliases.tagId, name: tagAliases.name })
				.from(tagAliases)
				.where(inArray(tagAliases.tagId, aliasTagIds));
			for (const alias of aliases) {
				aliasesByKey.set(`${alias.tagId}:${normalizeTagName(alias.name).key}`, alias.name);
			}
		}

		return rows.map((row) => ({
			tag: row.tag,
			matchedName: row.isPrimary
				? row.tag.name
				: (aliasesByKey.get(`${row.tag.id}:${row.normalizedName}`) ?? row.normalizedName),
			kind: row.isPrimary ? 'name' : 'alias'
		}));
	}
}
