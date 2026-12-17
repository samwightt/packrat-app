import { relations, sql } from 'drizzle-orm';
import {
	boolean,
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex
} from 'drizzle-orm/pg-core';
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

export const tags = pgTable(
	'tags',
	{
		id: text('id').primaryKey(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		slug: text('slug').notNull(),
		description: text('description'),
		// Millisecond precision matches JS Dates so updated_at round-trips exactly.
		createdAt: timestamp('created_at', { precision: 3 }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { precision: 3 }).defaultNow().notNull()
	},
	(table) => [unique('tags_owner_id_slug_unique').on(table.ownerId, table.slug)]
);

export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;

// Parent links form a DAG; helpers in tags.ts enforce that no edge creates a cycle.
export const tagParents = pgTable(
	'tag_parents',
	{
		childId: text('child_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' }),
		parentId: text('parent_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' })
	},
	(table) => [
		primaryKey({ columns: [table.childId, table.parentId] }),
		index('tag_parents_parent_id_idx').on(table.parentId)
	]
);

export type TagParent = typeof tagParents.$inferSelect;
export type NewTagParent = typeof tagParents.$inferInsert;

export const tagAliases = pgTable(
	'tag_aliases',
	{
		id: text('id').primaryKey(),
		tagId: text('tag_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' }),
		name: text('name').notNull()
	},
	(table) => [index('tag_aliases_tag_id_idx').on(table.tagId)]
);

export type TagAlias = typeof tagAliases.$inferSelect;
export type NewTagAlias = typeof tagAliases.$inferInsert;

// Every tag name and alias writes a row here. The unique constraint is the single source of
// truth for case-insensitive uniqueness across names and aliases within an account.
export const tagNames = pgTable(
	'tag_names',
	{
		id: text('id').primaryKey(),
		ownerId: text('owner_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		normalizedName: text('normalized_name').notNull(),
		tagId: text('tag_id')
			.notNull()
			.references(() => tags.id, { onDelete: 'cascade' }),
		isPrimary: boolean('is_primary').default(false).notNull()
	},
	(table) => [
		unique('tag_names_owner_id_normalized_name_unique').on(table.ownerId, table.normalizedName),
		uniqueIndex('tag_names_primary_per_tag_unique')
			.on(table.tagId)
			.where(sql`"is_primary"`)
	]
);

export type TagName = typeof tagNames.$inferSelect;
export type NewTagName = typeof tagNames.$inferInsert;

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

export const tagsRelations = relations(tags, ({ one, many }) => ({
	owner: one(user, {
		fields: [tags.ownerId],
		references: [user.id]
	}),
	aliases: many(tagAliases),
	names: many(tagNames)
}));

export const tagAliasesRelations = relations(tagAliases, ({ one }) => ({
	tag: one(tags, {
		fields: [tagAliases.tagId],
		references: [tags.id]
	})
}));

export const tagNamesRelations = relations(tagNames, ({ one }) => ({
	owner: one(user, {
		fields: [tagNames.ownerId],
		references: [user.id]
	}),
	tag: one(tags, {
		fields: [tagNames.tagId],
		references: [tags.id]
	})
}));
