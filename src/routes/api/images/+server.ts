import { json } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { ImageUploadConflictError, ImageUploads } from '#lib/server/images.ts';
import { Storage } from '#lib/server/storage.ts';
import { resolveStorageConfig } from '#lib/server/storage-config.ts';
import { imageUploadRequestSchema } from '#lib/validation/images.ts';
import type { RequestHandler } from './$types';

const uploads = new ImageUploads(db, new Storage(resolveStorageConfig()));

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to upload images.' }, { status: 401 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ message: 'Send the upload details as JSON.' }, { status: 400 });
	}

	const parsed = v.safeParse(imageUploadRequestSchema, body);
	if (!parsed.success) {
		return json(
			{ message: parsed.issues[0]?.message ?? 'Check the upload details.' },
			{ status: 400 }
		);
	}

	try {
		const { item, image, upload } = await uploads.create(locals.user.id, parsed.output);

		return json(
			{
				item: {
					id: item.id,
					kind: item.kind,
					title: item.title,
					description: item.description,
					createdAt: item.createdAt.toISOString()
				},
				image: {
					itemId: image.itemId,
					originalFilename: image.originalFilename,
					contentType: image.contentType,
					byteSize: image.byteSize,
					status: image.status
				},
				upload
			},
			{ status: 201 }
		);
	} catch (error) {
		if (error instanceof ImageUploadConflictError) {
			return json({ message: error.message }, { status: 409 });
		}
		throw error;
	}
};
