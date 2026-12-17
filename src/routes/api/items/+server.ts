import { json } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { InvalidItemCursorError } from '#lib/server/items.ts';
import { loadLibraryPage } from '#lib/server/library.ts';
import { libraryPageQuerySchema } from '#lib/validation/library.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to view your library.' }, { status: 401 });
	}

	const rawCursor = url.searchParams.get('cursor');
	const parsed = v.safeParse(
		libraryPageQuerySchema,
		rawCursor === null ? {} : { cursor: rawCursor }
	);
	if (!parsed.success) {
		return json(
			{ message: parsed.issues[0]?.message ?? 'Check the page cursor.' },
			{ status: 400 }
		);
	}

	try {
		const page = await loadLibraryPage(db, locals.user.id, { cursor: parsed.output.cursor });
		return json(page);
	} catch (error) {
		if (error instanceof InvalidItemCursorError) {
			return json(
				{ message: 'That page link is not valid. Refresh the library and try again.' },
				{ status: 400 }
			);
		}
		throw error;
	}
};
