import { fireEvent, render, screen } from '@testing-library/svelte';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import NoteEditor from './NoteEditor.svelte';
import type { NotePayload } from '#lib/notes/types.ts';

const { gotoMock } = vi.hoisted(() => ({ gotoMock: vi.fn() }));

vi.mock('$app/navigation', () => ({
	beforeNavigate: vi.fn(),
	onNavigate: vi.fn(),
	goto: gotoMock
}));

const origin = 'http://localhost:3000';
const note: NotePayload = {
	id: 'note-1',
	title: 'Groceries',
	bodyText: 'Milk and eggs',
	createdAt: '2026-01-01T10:00:00.000Z',
	updatedAt: '2026-01-02T10:00:00.000Z'
};

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	server.resetHandlers();
	gotoMock.mockReset();
});
afterAll(() => server.close());

describe('NoteEditor', () => {
	it('shows an existing note with its timestamps and saved status', () => {
		render(NoteEditor, { initial: note });

		expect(screen.getByLabelText('Title')).toHaveProperty('value', 'Groceries');
		expect(screen.getByLabelText('Note body')).toHaveProperty('value', 'Milk and eggs');
		expect(screen.getByText('Saved ✓')).toBeTruthy();
		expect(screen.getByText(/Created/)).toBeTruthy();
		expect(screen.getByText(/Updated/)).toBeTruthy();
	});

	it('creates a note on the first flush and replaces the URL with the item page', async () => {
		let body: unknown;
		server.use(
			http.post(`${origin}/api/notes`, async ({ request }) => {
				body = await request.json();
				return HttpResponse.json(
					{ note: { ...note, title: 'Ideas', bodyText: 'A thought' } },
					{ status: 201 }
				);
			})
		);
		gotoMock.mockResolvedValue(undefined);

		render(NoteEditor);
		const title = screen.getByLabelText('Title');
		const bodyField = screen.getByLabelText('Note body');

		await fireEvent.input(title, { target: { value: 'Ideas' } });
		await fireEvent.input(bodyField, { target: { value: 'A thought' } });
		expect(screen.getByText('Saving…')).toBeTruthy();

		await fireEvent.blur(bodyField);

		await vi.waitFor(() => expect(screen.getByText('Saved ✓')).toBeTruthy());
		expect(body).toEqual({ title: 'Ideas', body: 'A thought' });
		expect(gotoMock).toHaveBeenCalledWith('/items/note-1', { replaceState: true });
		expect(screen.getByText(/Created/)).toBeTruthy();
		expect(screen.getByText(/Updated/)).toBeTruthy();
	});

	it('shows an error, keeps the text, and retries on request', async () => {
		let attempts = 0;
		server.use(
			http.post(`${origin}/api/notes`, () => {
				attempts += 1;
				if (attempts === 1) {
					return HttpResponse.json({ message: 'Down' }, { status: 503 });
				}
				return HttpResponse.json({ note: { ...note, title: '', bodyText: 'Keep me' } });
			})
		);

		render(NoteEditor);
		const body = screen.getByLabelText('Note body');
		await fireEvent.input(body, { target: { value: 'Keep me' } });
		await fireEvent.blur(body);

		const retry = await screen.findByRole('button', { name: "Couldn't save, retry" });
		expect(body).toHaveProperty('value', 'Keep me');

		await fireEvent.click(retry);
		await vi.waitFor(() => expect(screen.getByText('Saved ✓')).toBeTruthy());
		expect(body).toHaveProperty('value', 'Keep me');
		expect(attempts).toBe(2);
	});

	it('shows a conflict with reload and leaves the local draft untouched until reload', async () => {
		const latest = {
			...note,
			title: 'From elsewhere',
			bodyText: 'Other tab text',
			updatedAt: '2026-01-03T10:00:00.000Z'
		};
		server.use(
			http.patch(`${origin}/api/notes/note-1`, () =>
				HttpResponse.json(
					{ message: 'This note changed elsewhere.', current: latest },
					{ status: 409 }
				)
			),
			http.get(`${origin}/api/notes/note-1`, () => HttpResponse.json({ note: latest }))
		);

		render(NoteEditor, { initial: note });
		const body = screen.getByLabelText('Note body');
		await fireEvent.input(body, { target: { value: 'Local edit' } });
		await fireEvent.blur(body);

		expect(await screen.findByText('This note changed elsewhere')).toBeTruthy();
		expect(body).toHaveProperty('value', 'Local edit');
		expect(screen.getByLabelText('Note body')).toHaveProperty('readOnly', true);

		await fireEvent.click(screen.getByRole('button', { name: 'Reload' }));

		await vi.waitFor(() => expect(screen.getByText('Saved ✓')).toBeTruthy());
		expect(screen.getByLabelText('Title')).toHaveProperty('value', 'From elsewhere');
		expect(screen.getByLabelText('Note body')).toHaveProperty('value', 'Other tab text');
		expect(screen.queryByText('This note changed elsewhere')).toBeNull();
	});
});
