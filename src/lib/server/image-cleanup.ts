import { and, eq, lt } from 'drizzle-orm';
import type { Database } from './db/factory';
import { images, items } from './db/schema';
import type { Storage } from './storage';

export const PENDING_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingImageCleanupOptions {
	now?: Date;
	ttlMs?: number;
}

export type ObjectDeleter = Pick<Storage, 'deleteObject'>;

export async function cleanupStalePendingImages(
	db: Database,
	storage: ObjectDeleter,
	options: PendingImageCleanupOptions = {}
): Promise<{ deleted: number }> {
	const cutoff = new Date(
		(options.now ?? new Date()).getTime() - (options.ttlMs ?? PENDING_IMAGE_TTL_MS)
	);
	const stale = await db
		.select({ itemId: images.itemId })
		.from(images)
		.innerJoin(items, eq(items.id, images.itemId))
		.where(and(eq(images.status, 'pending'), lt(items.createdAt, cutoff)));

	let deleted = 0;
	for (const { itemId } of stale) {
		const removed = await db.transaction(async (tx) => {
			// Lock and re-check inside the transaction so an upload event that just claimed the
			// image cannot lose its object to the cleanup pass.
			const [row] = await tx
				.select({ itemId: images.itemId, originalKey: images.originalKey })
				.from(images)
				.innerJoin(items, eq(items.id, images.itemId))
				.where(
					and(eq(images.itemId, itemId), eq(images.status, 'pending'), lt(items.createdAt, cutoff))
				)
				.limit(1)
				.for('update');

			if (!row) return false;

			await tx.delete(items).where(eq(items.id, row.itemId));
			await storage.deleteObject(row.originalKey);
			return true;
		});

		if (removed) deleted++;
	}

	return { deleted };
}
