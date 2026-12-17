import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { ImageUploads } from '#lib/server/images.ts';
import { Storage } from '#lib/server/storage.ts';
import { resolveStorageConfig } from '#lib/server/storage-config.ts';
import type { RequestHandler } from './$types';

const uploads = new ImageUploads(db, new Storage(resolveStorageConfig()));

export const DELETE: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to upload images.' }, { status: 401 });
	}

	const discarded = await uploads.discardPending(locals.user.id, params.itemId);
	if (!discarded) {
		return json({ message: 'That upload is no longer waiting to be sent.' }, { status: 404 });
	}

	return new Response(null, { status: 204 });
};
