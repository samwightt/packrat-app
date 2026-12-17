import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { ImageUploads } from '#lib/server/images.ts';
import { Storage } from '#lib/server/storage.ts';
import { resolveStorageConfig } from '#lib/server/storage-config.ts';
import type { RequestHandler } from './$types';

const uploads = new ImageUploads(db, new Storage(resolveStorageConfig()));

export const POST: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to upload images.' }, { status: 401 });
	}

	const upload = await uploads.refreshUpload(locals.user.id, params.itemId);
	if (!upload) {
		return json({ message: 'That upload is no longer waiting to be sent.' }, { status: 404 });
	}

	return json(upload);
};
