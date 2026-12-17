import { db } from '#lib/server/db/index.ts';
import { listImageStatuses } from '#lib/server/images.ts';
import { ItemRepository } from '#lib/server/items.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { user } = await parent();
	const ownerId = user.id;

	const library = await new ItemRepository(db).list(ownerId);
	const imageStatuses = await listImageStatuses(
		db,
		ownerId,
		library.items.filter((item) => item.kind === 'image').map((item) => item.id)
	);

	return {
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
