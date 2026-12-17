import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { ItemRepository } from '#lib/server/items.ts';
import { NoteRepository, toNotePayload } from '#lib/server/notes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, params }) => {
	const { user } = await parent();
	const ownerId = user.id;
	const item = await new ItemRepository(db).get(ownerId, params.id);
	if (!item) error(404, 'Not found');

	if (item.kind === 'note') {
		const note = await new NoteRepository(db).get(ownerId, params.id);
		if (!note) error(404, 'Not found');
		return { kind: 'note' as const, note: toNotePayload(note) };
	}

	error(404, 'Not found');
};
