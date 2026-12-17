import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Database } from './db/factory';
import { items, type Item, type ItemKind } from './db/schema';

export type { Item, ItemKind } from './db/schema';

export const DEFAULT_ITEM_PAGE_SIZE = 24;
export const MAX_ITEM_PAGE_SIZE = 100;

interface ItemCursor {
	createdAt: Date;
	id: string;
}

export class InvalidItemCursorError extends Error {
	constructor() {
		super('Invalid item cursor');
		this.name = 'InvalidItemCursorError';
	}
}

// Clients treat the token as opaque, though it is only URL-safe base64 JSON: SQL owner scoping
// is the security boundary, so tampering only moves the caller's own pagination position.
function encodeItemCursor({ createdAt, id }: ItemCursor): string {
	return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id })).toString(
		'base64url'
	);
}

function decodeItemCursor(cursor: string): ItemCursor {
	let payload: unknown;

	try {
		payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
	} catch {
		throw new InvalidItemCursorError();
	}

	if (
		typeof payload !== 'object' ||
		payload === null ||
		typeof (payload as { createdAt?: unknown }).createdAt !== 'string' ||
		typeof (payload as { id?: unknown }).id !== 'string' ||
		!(payload as { id: string }).id
	) {
		throw new InvalidItemCursorError();
	}

	const { createdAt: rawCreatedAt, id } = payload as { createdAt: string; id: string };
	const createdAt = new Date(rawCreatedAt);
	if (Number.isNaN(createdAt.getTime())) throw new InvalidItemCursorError();

	return { createdAt, id };
}

function normalizeLimit(limit = DEFAULT_ITEM_PAGE_SIZE): number {
	if (!Number.isInteger(limit) || limit < 1) {
		throw new Error('Item page limit must be a positive integer');
	}

	return Math.min(limit, MAX_ITEM_PAGE_SIZE);
}

export class ItemRepository {
	constructor(private readonly db: Database) {}

	async create(
		ownerId: string,
		input: {
			kind: ItemKind;
			title?: string | null;
			description?: string | null;
		}
	): Promise<Item> {
		const [created] = await this.db
			.insert(items)
			.values({
				id: randomUUID(),
				ownerId,
				kind: input.kind,
				title: input.title ?? null,
				description: input.description ?? null
			})
			.returning();

		if (!created) throw new Error('Failed to create item');
		return created;
	}

	async get(ownerId: string, id: string): Promise<Item | null> {
		const [item] = await this.db
			.select()
			.from(items)
			.where(and(eq(items.id, id), eq(items.ownerId, ownerId), isNull(items.deletedAt)))
			.limit(1);

		return item ?? null;
	}

	async list(
		ownerId: string,
		options: {
			cursor?: string | null;
			limit?: number;
		} = {}
	): Promise<{ items: Item[]; nextCursor: string | null }> {
		const size = normalizeLimit(options.limit);
		const decoded = options.cursor ? decodeItemCursor(options.cursor) : undefined;
		// Keyset paging with (created_at DESC, id DESC): rows after the cursor are older, or share
		// its timestamp with a smaller id (the tiebreaker).
		const rowsAfterCursor = decoded
			? or(
					lt(items.createdAt, decoded.createdAt),
					and(eq(items.createdAt, decoded.createdAt), lt(items.id, decoded.id))
				)
			: undefined;

		const rows = await this.db
			.select()
			.from(items)
			.where(and(eq(items.ownerId, ownerId), isNull(items.deletedAt), rowsAfterCursor))
			.orderBy(desc(items.createdAt), desc(items.id))
			.limit(size + 1);

		const hasMore = rows.length > size;
		const page = hasMore ? rows.slice(0, size) : rows;
		const last = page.at(-1);

		return {
			items: page,
			nextCursor: hasMore && last ? encodeItemCursor(last) : null
		};
	}

	async update(
		ownerId: string,
		id: string,
		changes: {
			title?: string | null;
			description?: string | null;
		}
	): Promise<Item | null> {
		const [updated] = await this.db
			.update(items)
			.set({ ...changes, updatedAt: new Date() })
			.where(and(eq(items.id, id), eq(items.ownerId, ownerId), isNull(items.deletedAt)))
			.returning();

		return updated ?? null;
	}
}
