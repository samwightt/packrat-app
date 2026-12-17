import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Database } from './db/factory';
import { images, items, type Image, type ImageStatus, type Item } from './db/schema';
import type { Storage } from './storage';

export const IMAGE_UPLOAD_URL_TTL_SECONDS = 300;

export function imageOriginalKey(ownerId: string, itemId: string): string {
	return `users/${ownerId}/images/${itemId}/original`;
}

export interface ImageUploadRequest {
	filename: string;
	contentType: string;
	byteSize: number;
	uploadKey: string;
}

export class ImageUploadConflictError extends Error {}

export interface ImageUploadTarget {
	url: string;
	contentType: string;
	expiresInSeconds: number;
}

export interface PendingImageUpload {
	item: Item;
	image: Image;
	upload: ImageUploadTarget;
}

export type UploadUrlSigner = Pick<Storage, 'createUploadUrl'>;

export class ImageUploads {
	constructor(
		private readonly db: Database,
		private readonly storage: UploadUrlSigner
	) {}

	async create(ownerId: string, input: ImageUploadRequest): Promise<PendingImageUpload> {
		const existing = await this.findByUploadKey(ownerId, input.uploadKey);
		if (existing) return this.resumePendingUpload(existing);

		const itemId = randomUUID();
		const originalKey = imageOriginalKey(ownerId, itemId);
		// Sign the URL before writing rows so a signing failure leaves nothing pending behind.
		const upload = await this.signUpload(originalKey, input.contentType, input.byteSize);

		try {
			// The image row and its item are one upload: either both exist or neither does.
			const { item, image } = await this.db.transaction(async (tx) => {
				const [item] = await tx
					.insert(items)
					.values({ id: itemId, ownerId, kind: 'image', title: input.filename })
					.returning();
				const [image] = await tx
					.insert(images)
					.values({
						itemId,
						originalKey,
						originalFilename: input.filename,
						contentType: input.contentType,
						byteSize: input.byteSize,
						uploadKey: input.uploadKey,
						status: 'pending'
					})
					.returning();

				if (!item || !image) throw new Error('Failed to create image upload');
				return { item, image };
			});

			return { item, image, upload };
		} catch (error) {
			if (isUniqueViolation(error)) {
				// A concurrent request with the same upload key won the insert race (or the key
				// belongs to someone else, which stays a conflict).
				const raced = await this.findByUploadKey(ownerId, input.uploadKey);
				if (raced) return this.resumePendingUpload(raced);
				throw new ImageUploadConflictError('That upload key is already in use.');
			}
			throw error;
		}
	}

	/** Signs a fresh PUT URL for a pending upload the caller can still finish, e.g. after a retry. */
	async refreshUpload(ownerId: string, itemId: string): Promise<ImageUploadTarget | null> {
		const [row] = await this.db
			.select({ image: images })
			.from(images)
			.innerJoin(items, eq(items.id, images.itemId))
			.where(
				and(
					eq(images.itemId, itemId),
					eq(items.ownerId, ownerId),
					eq(images.status, 'pending'),
					isNull(items.deletedAt)
				)
			)
			.limit(1);

		return row
			? this.signUpload(row.image.originalKey, row.image.contentType, row.image.byteSize)
			: null;
	}

	/** Deletes a still-pending upload (and its item) that the user removed before finishing. */
	async discardPending(ownerId: string, itemId: string): Promise<boolean> {
		// Re-check the pending status inside the delete so a concurrent status change cannot
		// let a dismiss remove an item that is already being processed.
		const pendingImage = this.db
			.select({ itemId: images.itemId })
			.from(images)
			.where(and(eq(images.itemId, itemId), eq(images.status, 'pending')));

		const deleted = await this.db
			.delete(items)
			.where(
				and(
					eq(items.id, itemId),
					eq(items.ownerId, ownerId),
					isNull(items.deletedAt),
					inArray(items.id, pendingImage)
				)
			)
			.returning({ id: items.id });

		return deleted.length > 0;
	}

	private async findByUploadKey(
		ownerId: string,
		uploadKey: string
	): Promise<{ item: Item; image: Image } | null> {
		const [row] = await this.db
			.select({ item: items, image: images })
			.from(images)
			.innerJoin(items, eq(items.id, images.itemId))
			.where(and(eq(images.uploadKey, uploadKey), eq(items.ownerId, ownerId)))
			.limit(1);

		return row ?? null;
	}

	private async resumePendingUpload(existing: {
		item: Item;
		image: Image;
	}): Promise<PendingImageUpload> {
		if (existing.item.deletedAt !== null) {
			throw new ImageUploadConflictError('That upload was removed. Add the file again.');
		}
		if (existing.image.status !== 'pending') {
			throw new ImageUploadConflictError('That upload has already been processed.');
		}

		return {
			...existing,
			upload: await this.signUpload(
				existing.image.originalKey,
				existing.image.contentType,
				existing.image.byteSize
			)
		};
	}

	private async signUpload(
		originalKey: string,
		contentType: string,
		byteSize: number
	): Promise<ImageUploadTarget> {
		const url = await this.storage.createUploadUrl(originalKey, {
			contentType,
			contentLength: byteSize,
			expiresInSeconds: IMAGE_UPLOAD_URL_TTL_SECONDS
		});

		return { url, contentType, expiresInSeconds: IMAGE_UPLOAD_URL_TTL_SECONDS };
	}
}

function isUniqueViolation(error: unknown): boolean {
	if (typeof error !== 'object' || error === null) return false;
	const record = error as { code?: unknown; cause?: unknown };
	if (record.code === '23505') return true;
	return record.cause !== undefined && record.cause !== error && isUniqueViolation(record.cause);
}

export async function listImageStatuses(
	db: Database,
	ownerId: string,
	itemIds: string[]
): Promise<Record<string, ImageStatus>> {
	if (itemIds.length === 0) return {};

	const rows = await db
		.select({ itemId: images.itemId, status: images.status })
		.from(images)
		.innerJoin(items, eq(items.id, images.itemId))
		.where(and(eq(items.ownerId, ownerId), inArray(images.itemId, itemIds)));

	return Object.fromEntries(rows.map(({ itemId, status }) => [itemId, status]));
}
