import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, like, ne } from 'drizzle-orm';
import { normalizeTagName, slugifyTagName, type NormalizedTagName } from '../validation/tags';
import type { Database } from './db/factory';
import { tagAliases, tagNames, tags, type Tag, type TagAlias } from './db/schema';

export type { Tag, TagAlias } from './db/schema';

export const DEFAULT_TAG_SEARCH_LIMIT = 20;
export const MAX_TAG_SEARCH_LIMIT = 100;

const MAX_SLUG_ATTEMPTS = 8;

export class TagNameConflictError extends Error {
	readonly code = 'TAG_NAME_CONFLICT';

	constructor(
		readonly attemptedName: string,
		readonly conflictingTag: { id: string; name: string }
	) {
		super(`The name "${attemptedName}" is already used by the tag "${conflictingTag.name}".`);
		this.name = 'TagNameConflictError';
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
	isPrimary: boolean;
}

function requireTagName(raw: string): NormalizedTagName {
	const normalized = normalizeTagName(raw);
	if (!normalized.name) throw new Error('Tag name is required');
	return normalized;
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

async function findNameConflict(
	db: Database,
	ownerId: string,
	normalizedName: string
): Promise<NameConflict | null> {
	const [row] = await db
		.select({ id: tags.id, name: tags.name, isPrimary: tagNames.isPrimary })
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

	async deleteTag(ownerId: string, tagId: string): Promise<boolean> {
		const deleted = await this.db
			.delete(tags)
			.where(and(eq(tags.id, tagId), eq(tags.ownerId, ownerId)))
			.returning({ id: tags.id });

		return deleted.length > 0;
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
