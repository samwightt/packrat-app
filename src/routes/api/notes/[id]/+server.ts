import { json } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { NoteRepository, toNotePayload } from '#lib/server/notes.ts';
import { noteUpdateSchema } from '#lib/validation/notes.ts';
import type { RequestHandler } from './$types';

const notesRepository = new NoteRepository(db);

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to read notes.' }, { status: 401 });
	}

	const note = await notesRepository.get(locals.user.id, params.id);
	if (!note) {
		return json({ message: 'Note not found.' }, { status: 404 });
	}

	return json({ note: toNotePayload(note) });
};

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to save notes.' }, { status: 401 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ message: 'Send the note as JSON.' }, { status: 400 });
	}

	const parsed = v.safeParse(noteUpdateSchema, body);
	if (!parsed.success) {
		return json({ message: parsed.issues[0]?.message ?? 'Check the note.' }, { status: 400 });
	}

	const result = await notesRepository.update(locals.user.id, params.id, parsed.output);
	if (!result) {
		return json({ message: 'Note not found.' }, { status: 404 });
	}

	if (result.status === 'conflict') {
		return json(
			{
				message: 'This note changed elsewhere.',
				current: toNotePayload(result.current)
			},
			{ status: 409 }
		);
	}

	return json({ note: toNotePayload(result.note) });
};
