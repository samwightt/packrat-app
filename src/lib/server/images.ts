import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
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
}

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
		const itemId = randomUUID();
		const originalKey = imageOriginalKey(ownerId, itemId);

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
					status: 'pending'
				})
				.returning();

			if (!item || !image) throw new Error('Failed to create image upload');
			return { item, image };
		});

		return { item, image, upload: await this.signUpload(image) };
	}

	/** Signs a fresh PUT URL for a pending upload the caller can still finish, e.g. after a retry. */
	async refreshUpload(ownerId: string, itemId: string): Promise<ImageUploadTarget | null> {
		const [row] = await this.db
			.select({ image: images })
			.from(images)
			.innerJoin(items, eq(items.id, images.itemId))
			.where(
				and(eq(images.itemId, itemId), eq(items.ownerId, ownerId), eq(images.status, 'pending'))
			)
			.limit(1);

		return row ? this.signUpload(row.image) : null;
	}

	private async signUpload(image: Image): Promise<ImageUploadTarget> {
		const url = await this.storage.createUploadUrl(image.originalKey, {
			contentType: image.contentType,
			contentLength: image.byteSize,
			expiresInSeconds: IMAGE_UPLOAD_URL_TTL_SECONDS
		});

		return { url, contentType: image.contentType, expiresInSeconds: IMAGE_UPLOAD_URL_TTL_SECONDS };
	}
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
