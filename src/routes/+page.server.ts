import { redirect } from '@sveltejs/kit';
import { auth } from '#lib/server/auth.ts';
import { db } from '#lib/server/db/index.ts';
import { listImageStatuses } from '#lib/server/images.ts';
import { ItemRepository } from '#lib/server/items.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(303, '/signin');
	const ownerId = locals.user.id;

	const library = await new ItemRepository(db).list(ownerId);
	const imageStatuses = await listImageStatuses(
		db,
		ownerId,
		library.items.filter((item) => item.kind === 'image').map((item) => item.id)
	);

	return {
		user: {
			name: locals.user.name,
			email: locals.user.email
		},
		items: library.items.map((item) => ({
			id: item.id,
			kind: item.kind,
			title: item.title,
			createdAt: item.createdAt.toISOString(),
			imageStatus: imageStatuses[item.id] ?? null
		})),
		nextCursor: library.nextCursor
	};
};

export const actions: Actions = {
	default: async ({ request }) => {
		await auth.api.signOut({ headers: request.headers });
		redirect(303, '/signin');
	}
};
