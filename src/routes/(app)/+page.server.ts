import { db } from '#lib/server/db/index.ts';
import { loadLibraryPage } from '#lib/server/library.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { user } = await parent();

	return loadLibraryPage(db, user.id);
};
