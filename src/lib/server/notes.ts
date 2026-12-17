import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { NotePayload } from '../notes/types.ts';
import type { Database } from './db/factory';
import { items, notes, type Item, type Note } from './db/schema';

export type { Item, Note } from './db/schema';

export interface NoteWithItem {
	item: Item;
	note: Note;
}

export type NoteUpdateResult =
	| { status: 'updated'; note: NoteWithItem }
	| { status: 'conflict'; current: NoteWithItem };

export function toNotePayload({ item, note }: NoteWithItem): NotePayload {
	return {
		id: item.id,
		title: item.title,
		bodyText: note.bodyText,
		createdAt: item.createdAt.toISOString(),
		updatedAt: item.updatedAt.toISOString()
	};
}

export class NoteRepository {
	constructor(private readonly db: Database) {}

	async create(
		ownerId: string,
		input: {
			title?: string | null;
			body?: string;
		}
	): Promise<NoteWithItem> {
		const itemId = randomUUID();

		return this.db.transaction(async (tx) => {
			const [item] = await tx
				.insert(items)
				.values({
					id: itemId,
					ownerId,
					kind: 'note',
					title: input.title ?? null
				})
				.returning();
			const [note] = await tx
				.insert(notes)
				.values({ itemId, bodyText: input.body ?? '' })
				.returning();

			if (!item || !note) throw new Error('Failed to create note');
			return { item, note };
		});
	}

	async get(ownerId: string, id: string): Promise<NoteWithItem | null> {
		const [row] = await this.db
			.select({ item: items, note: notes })
			.from(items)
			.innerJoin(notes, eq(notes.itemId, items.id))
			.where(
				and(
					eq(items.id, id),
					eq(items.ownerId, ownerId),
					eq(items.kind, 'note'),
					isNull(items.deletedAt)
				)
			)
			.limit(1);

		return row ?? null;
	}

	async update(
		ownerId: string,
		id: string,
		changes: {
			title?: string | null;
			body?: string;
			expectedUpdatedAt: Date;
		}
	): Promise<NoteUpdateResult | null> {
		// Guarantee a strictly newer timestamp so a stale tab cannot keep using the old token.
		const nextUpdatedAt = new Date(Math.max(Date.now(), changes.expectedUpdatedAt.getTime() + 1));

		return this.db.transaction(async (tx) => {
			const [updatedItem] = await tx
				.update(items)
				.set({
					...(changes.title !== undefined ? { title: changes.title } : {}),
					updatedAt: nextUpdatedAt
				})
				.where(
					and(
						eq(items.id, id),
						eq(items.ownerId, ownerId),
						eq(items.kind, 'note'),
						isNull(items.deletedAt),
						eq(items.updatedAt, changes.expectedUpdatedAt)
					)
				)
				.returning();

			if (updatedItem) {
				const [updatedNote] =
					changes.body !== undefined
						? await tx
								.update(notes)
								.set({ bodyText: changes.body })
								.where(eq(notes.itemId, id))
								.returning()
						: await tx.select().from(notes).where(eq(notes.itemId, id)).limit(1);

				if (!updatedNote) throw new Error('Failed to update note');
				return {
					status: 'updated',
					note: { item: updatedItem, note: updatedNote }
				};
			}

			const [current] = await tx
				.select({ item: items, note: notes })
				.from(items)
				.innerJoin(notes, eq(notes.itemId, items.id))
				.where(
					and(
						eq(items.id, id),
						eq(items.ownerId, ownerId),
						eq(items.kind, 'note'),
						isNull(items.deletedAt)
					)
				)
				.limit(1);

			return current ? { status: 'conflict', current } : null;
		});
	}
}
