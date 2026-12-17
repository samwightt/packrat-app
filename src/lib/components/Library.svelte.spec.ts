import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import type { LibraryItem } from '#lib/library.ts';
import Library from './Library.svelte';

const apiOrigin = 'http://localhost:3000';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function item(overrides: Partial<LibraryItem> = {}): LibraryItem {
	return {
		id: 'item-1',
		kind: 'image',
		title: 'Harbour',
		createdAt: '2026-01-01T00:00:00.000Z',
		imageStatus: 'ready',
		...overrides
	};
}

function cardTitles() {
	return screen
		.getAllByRole('listitem')
		.map((card) => within(card).getByRole('heading').textContent?.trim());
}

describe('Library', () => {
	it('shows the empty state and upload call to action', async () => {
		const onUpload = vi.fn();
		render(Library, { items: [], nextCursor: null, onUpload });

		expect(screen.getByRole('heading', { name: 'Your first save will live here.' })).toBeTruthy();
		expect(screen.queryByRole('list', { name: 'Library items' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Upload an image' }));
		expect(onUpload).toHaveBeenCalledOnce();
	});

	it('renders a populated library with its count and card states', () => {
		render(Library, {
			items: [
				item({ id: 'newer', title: 'Harbour at dawn', imageStatus: 'pending' }),
				item({ id: 'older', kind: 'note', title: null, imageStatus: null })
			],
			nextCursor: null
		});

		expect(screen.getByRole('heading', { name: 'Recent saves' })).toBeTruthy();
		expect(screen.getByText('2 items')).toBeTruthy();
		expect(cardTitles()).toEqual(['Harbour at dawn', 'Untitled note']);

		const cards = screen.getAllByRole('listitem');
		expect(within(cards[0]!).getByText('Pending')).toBeTruthy();
		expect(within(cards[1]!).getByText('Note')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
	});

	it('appends the next page in order without duplicates and reaches the end', async () => {
		const requests: string[] = [];
		server.use(
			http.get(`${apiOrigin}/api/items`, ({ request }) => {
				requests.push(request.url);
				return HttpResponse.json({
					items: [
						item({ id: 'item-2', title: 'Item 2' }),
						item({ id: 'item-3', title: 'Item 3' }),
						item({ id: 'item-4', title: 'Item 4' })
					],
					nextCursor: null
				});
			})
		);

		render(Library, {
			items: [item({ id: 'item-1', title: 'Item 1' }), item({ id: 'item-2', title: 'Item 2' })],
			nextCursor: 'cursor-1'
		});
		expect(screen.getByText('Showing the newest 2')).toBeTruthy();

		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

		await vi.waitFor(() => expect(screen.getByText('4 items')).toBeTruthy());
		expect(cardTitles()).toEqual(['Item 1', 'Item 2', 'Item 3', 'Item 4']);
		expect(requests).toHaveLength(1);
		expect(new URL(requests[0]!).searchParams.get('cursor')).toBe('cursor-1');
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
	});

	it('disables the button and marks it busy while loading', async () => {
		let release: (response: Response) => void = () => {};
		const pending = new Promise<Response>((resolve) => {
			release = resolve;
		});
		let requests = 0;
		server.use(
			http.get(`${apiOrigin}/api/items`, () => {
				requests += 1;
				return pending;
			})
		);

		render(Library, {
			items: [item({ id: 'item-1', title: 'Item 1' }), item({ id: 'item-2', title: 'Item 2' })],
			nextCursor: 'cursor-1'
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		await vi.waitFor(() =>
			expect(screen.getByRole('button', { name: 'Loading more…' })).toBeTruthy()
		);

		const loadingButton = screen.getByRole('button', { name: 'Loading more…' });
		expect(loadingButton.hasAttribute('disabled')).toBe(true);
		expect(loadingButton.getAttribute('aria-busy')).toBe('true');
		expect(screen.getByText('Showing the newest 2')).toBeTruthy();

		await fireEvent.click(loadingButton);
		expect(requests).toBe(1);

		release(
			HttpResponse.json({
				items: [item({ id: 'item-3', title: 'Item 3' })],
				nextCursor: null
			})
		);
		await vi.waitFor(() => expect(screen.getByText('3 items')).toBeTruthy());
		expect(cardTitles()).toEqual(['Item 1', 'Item 2', 'Item 3']);
	});

	it('shows an inline error with retry and loads once retried', async () => {
		let attempts = 0;
		server.use(
			http.get(`${apiOrigin}/api/items`, () => {
				attempts += 1;
				if (attempts === 1) {
					return HttpResponse.json({ message: 'The library is busy. Try again.' }, { status: 503 });
				}
				return HttpResponse.json({
					items: [item({ id: 'item-3', title: 'Item 3' })],
					nextCursor: null
				});
			})
		);

		render(Library, {
			items: [item({ id: 'item-1', title: 'Item 1' }), item({ id: 'item-2', title: 'Item 2' })],
			nextCursor: 'cursor-1'
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

		await vi.waitFor(() =>
			expect(screen.getByRole('alert').textContent).toContain('The library is busy. Try again.')
		);
		expect(screen.getAllByRole('listitem')).toHaveLength(2);
		expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

		await vi.waitFor(() => expect(screen.getByText('3 items')).toBeTruthy());
		expect(screen.queryByRole('alert')).toBeNull();
		expect(cardTitles()).toEqual(['Item 1', 'Item 2', 'Item 3']);
		expect(attempts).toBe(2);
	});

	it('shows a connection error fallback and keeps the page loaded', async () => {
		server.use(http.get(`${apiOrigin}/api/items`, () => HttpResponse.error()));

		render(Library, {
			items: [item({ id: 'item-1', title: 'Item 1' })],
			nextCursor: 'cursor-1'
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));

		await vi.waitFor(() =>
			expect(screen.getByRole('alert').textContent).toContain(
				'Could not load more items. Check your connection and try again.'
			)
		);
		expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
	});

	it('resets to the refreshed first page and paginates again', async () => {
		const cursors: string[] = [];
		server.use(
			http.get(`${apiOrigin}/api/items`, ({ request }) => {
				const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
				cursors.push(cursor);
				if (cursor === 'first') {
					return HttpResponse.json({
						items: [item({ id: 'item-3', title: 'Item 3' })],
						nextCursor: null
					});
				}
				return HttpResponse.json({
					items: [item({ id: 'refreshed-older', title: 'Refreshed older' })],
					nextCursor: null
				});
			})
		);

		const { rerender } = render(Library, {
			items: [item({ id: 'item-1', title: 'Item 1' }), item({ id: 'item-2', title: 'Item 2' })],
			nextCursor: 'first'
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		await vi.waitFor(() => expect(screen.getByText('3 items')).toBeTruthy());

		await rerender({
			items: [item({ id: 'fresh-1', title: 'Fresh 1' }), item({ id: 'fresh-2', title: 'Fresh 2' })],
			nextCursor: 'second'
		});

		await vi.waitFor(() => expect(cardTitles()).toEqual(['Fresh 1', 'Fresh 2']));
		expect(screen.getByText('Showing the newest 2')).toBeTruthy();

		await fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		await vi.waitFor(() => expect(screen.getByText('3 items')).toBeTruthy());
		expect(cursors).toEqual(['first', 'second']);
		expect(cardTitles()).toEqual(['Fresh 1', 'Fresh 2', 'Refreshed older']);
	});
});
