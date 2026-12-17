import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { fetchNote, saveNote } from './client.ts';
import type { NotePayload } from './types.ts';

const origin = 'http://localhost';
const note: NotePayload = {
	id: 'note-1',
	title: 'Groceries',
	bodyText: 'Milk and eggs',
	createdAt: '2026-01-01T10:00:00.000Z',
	updatedAt: '2026-01-02T10:00:00.000Z'
};

const server = setupServer();
const fetchRelative: typeof fetch = (input, init) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	return fetch(new URL(url, origin), init);
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('saveNote', () => {
	it('creates a note with a POST and returns the saved payload', async () => {
		let body: unknown;
		server.use(
			http.post(`${origin}/api/notes`, async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ note }, { status: 201 });
			})
		);

		const result = await saveNote(
			{ kind: 'create', title: 'Groceries', body: 'Milk and eggs' },
			fetchRelative
		);

		expect(body).toEqual({ title: 'Groceries', body: 'Milk and eggs' });
		expect(result).toEqual({ status: 'saved', note });
	});

	it('updates a note with expectedUpdatedAt', async () => {
		let method = '';
		let body: unknown;
		server.use(
			http.patch(`${origin}/api/notes/note-1`, async ({ request }) => {
				method = request.method;
				body = await request.json();
				return HttpResponse.json({ note });
			})
		);

		const result = await saveNote(
			{
				kind: 'update',
				id: 'note-1',
				title: 'Groceries',
				body: 'Milk and eggs',
				expectedUpdatedAt: note.updatedAt
			},
			fetchRelative
		);

		expect(method).toBe('PATCH');
		expect(body).toEqual({
			title: 'Groceries',
			body: 'Milk and eggs',
			expectedUpdatedAt: note.updatedAt
		});
		expect(result).toEqual({ status: 'saved', note });
	});

	it('maps a 409 into a conflict with the current server note', async () => {
		const current = { ...note, bodyText: 'From another tab' };
		server.use(
			http.patch(`${origin}/api/notes/note-1`, () =>
				HttpResponse.json({ message: 'This note changed elsewhere.', current }, { status: 409 })
			)
		);

		expect(
			await saveNote(
				{
					kind: 'update',
					id: 'note-1',
					title: 'Groceries',
					body: 'Mine',
					expectedUpdatedAt: note.updatedAt
				},
				fetchRelative
			)
		).toEqual({ status: 'conflict', current });
	});

	it('classifies server and network failures as retryable', async () => {
		server.use(
			http.post(`${origin}/api/notes`, () =>
				HttpResponse.json({ message: 'Down' }, { status: 503 })
			)
		);
		expect(await saveNote({ kind: 'create', title: '', body: 'x' }, fetchRelative)).toEqual({
			status: 'error',
			retryable: true
		});

		server.use(http.post(`${origin}/api/notes`, () => HttpResponse.error()));
		expect(await saveNote({ kind: 'create', title: '', body: 'x' }, fetchRelative)).toEqual({
			status: 'error',
			retryable: true
		});
	});

	it('does not retry validation failures or malformed responses', async () => {
		server.use(
			http.post(`${origin}/api/notes`, () =>
				HttpResponse.json({ message: 'Check the note.' }, { status: 400 })
			)
		);
		expect(await saveNote({ kind: 'create', title: '', body: 'x' }, fetchRelative)).toEqual({
			status: 'error',
			retryable: false
		});

		server.use(http.post(`${origin}/api/notes`, () => HttpResponse.json({}, { status: 201 })));
		expect(await saveNote({ kind: 'create', title: '', body: 'x' }, fetchRelative)).toEqual({
			status: 'error',
			retryable: false
		});

		server.use(
			http.patch(`${origin}/api/notes/note-1`, () =>
				HttpResponse.json({ message: 'Conflict' }, { status: 409 })
			)
		);
		expect(
			await saveNote(
				{
					kind: 'update',
					id: 'note-1',
					title: '',
					body: 'x',
					expectedUpdatedAt: note.updatedAt
				},
				fetchRelative
			)
		).toEqual({ status: 'error', retryable: false });
	});
});

describe('fetchNote', () => {
	it('loads the latest note for a conflict reload', async () => {
		server.use(http.get(`${origin}/api/notes/note-1`, () => HttpResponse.json({ note })));
		expect(await fetchNote('note-1', fetchRelative)).toEqual(note);
	});

	it('returns null when the note is unavailable', async () => {
		server.use(
			http.get(`${origin}/api/notes/missing`, () =>
				HttpResponse.json({ message: 'Note not found.' }, { status: 404 })
			)
		);
		expect(await fetchNote('missing', fetchRelative)).toBeNull();

		server.use(http.get(`${origin}/api/notes/note-1`, () => HttpResponse.error()));
		expect(await fetchNote('note-1', fetchRelative)).toBeNull();
	});
});
