import { relations } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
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

export const itemsRelations = relations(items, ({ one }) => ({
	owner: one(user, {
		fields: [items.ownerId],
		references: [user.id]
	})
}));
