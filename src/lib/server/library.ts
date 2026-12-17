import type { LibraryPage } from '../library';
import type { Database } from './db/factory';
import { listImageStatuses } from './images';
import { ItemRepository } from './items';

export async function loadLibraryPage(
	db: Database,
	ownerId: string,
	options: { cursor?: string | null } = {}
): Promise<LibraryPage> {
	const library = await new ItemRepository(db).list(ownerId, { cursor: options.cursor });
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
}
