import { json } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { NoteRepository, toNotePayload } from '#lib/server/notes.ts';
import { noteCreateSchema } from '#lib/validation/notes.ts';
import type { RequestHandler } from './$types';

const notesRepository = new NoteRepository(db);

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to create notes.' }, { status: 401 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ message: 'Send the note as JSON.' }, { status: 400 });
	}

	const parsed = v.safeParse(noteCreateSchema, body);
	if (!parsed.success) {
		return json({ message: parsed.issues[0]?.message ?? 'Check the note.' }, { status: 400 });
	}

	const created = await notesRepository.create(locals.user.id, parsed.output);
	return json({ note: toNotePayload(created) }, { status: 201 });
};
