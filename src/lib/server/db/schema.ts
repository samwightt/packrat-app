import { relations, sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth.schema';

export * from './auth.schema';

export const itemKind = pgEnum('item_kind', ['image', 'note']);

export const items = pgTable(
	'items',
	{
		id: text('id').primaryKey(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: itemKind('kind').notNull(),
		title: text('title'),
		description: text('description'),
		// Millisecond precision matches JS Dates so (created_at, id) cursors round-trip exactly.
		createdAt: timestamp('created_at', { precision: 3 }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { precision: 3 }).defaultNow().notNull(),
		deletedAt: timestamp('deleted_at', { precision: 3 })
	},
	(table) => [
		index('items_owner_id_created_at_id_idx').on(
			table.ownerId,
			table.createdAt.desc(),
			table.id.desc()
		)
	]
);

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type ItemKind = Item['kind'];

export const imageStatus = pgEnum('image_status', ['pending', 'processing', 'ready', 'failed']);

export const images = pgTable(
	'images',
	{
		itemId: text('item_id')
			.primaryKey()
			.references(() => items.id, { onDelete: 'cascade' }),
		originalKey: text('original_key').notNull(),
		originalFilename: text('original_filename').notNull(),
		contentType: text('content_type').notNull(),
		byteSize: integer('byte_size').notNull(),
		// Client-generated key so a retried create reuses the pending row instead of duplicating it.
		uploadKey: text('upload_key').notNull().unique(),
		status: imageStatus('status').notNull().default('pending'),
		error: text('error')
	},
	(table) => [check('images_byte_size_positive', sql`${table.byteSize} > 0`)]
);

export type Image = typeof images.$inferSelect;
export type NewImage = typeof images.$inferInsert;
export type ImageStatus = Image['status'];

export const notes = pgTable('notes', {
	itemId: text('item_id')
		.primaryKey()
		.references(() => items.id, { onDelete: 'cascade' }),
	bodyText: text('body_text').notNull().default('')
});

export type Note = typeof notes.$inferSelect;
export type NewNote = typeof notes.$inferInsert;

export const itemsRelations = relations(items, ({ one }) => ({
	owner: one(user, {
		fields: [items.ownerId],
		references: [user.id]
	}),
	image: one(images, {
		fields: [items.id],
		references: [images.itemId]
	}),
	note: one(notes, {
		fields: [items.id],
		references: [notes.itemId]
	})
}));

export const imagesRelations = relations(images, ({ one }) => ({
	item: one(items, {
		fields: [images.itemId],
		references: [items.id]
	})
}));

export const notesRelations = relations(notes, ({ one }) => ({
	item: one(items, {
		fields: [notes.itemId],
		references: [items.id]
	})
}));
