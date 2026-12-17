import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import TagAutocomplete from './TagAutocomplete.svelte';

const apiOrigin = 'http://localhost:3000';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function matches() {
	return {
		matches: [
			{
				tag: { id: 'cat', name: 'cat', slug: 'cat' },
				matchedName: 'kitty',
				kind: 'alias'
			},
			{
				tag: { id: 'cats', name: 'cats', slug: 'cats' },
				matchedName: 'cats',
				kind: 'name'
			}
		]
	};
}

describe('TagAutocomplete', () => {
	it('searches as you type, shows alias matches, and fills the canonical name on click', async () => {
		const requests: string[] = [];
		server.use(
			http.get(`${apiOrigin}/api/tags/search`, ({ request }) => {
				requests.push(request.url);
				return HttpResponse.json(matches());
			})
		);

		render(TagAutocomplete, {
			id: 'parent-tag',
			name: 'parent',
			label: 'Add a parent'
		});

		const input = screen.getByLabelText('Add a parent') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: 'kit' } });

		await waitFor(() => expect(screen.getByRole('option', { name: /kitty/ })).toBeTruthy());
		expect(requests).toHaveLength(1);
		const url = new URL(requests[0]!);
		expect(url.searchParams.get('q')).toBe('kit');
		expect(screen.getByRole('option', { name: /kitty.*cat.*alias/ })).toBeTruthy();

		await fireEvent.click(screen.getByRole('option', { name: /kitty.*cat/ }));
		expect(input.value).toBe('cat');
		expect(screen.queryByRole('listbox')).toBeNull();
	});

	it('filters excluded tags, supports keyboard selection, and closes on Escape', async () => {
		server.use(http.get(`${apiOrigin}/api/tags/search`, () => HttpResponse.json(matches())));

		render(TagAutocomplete, {
			id: 'parent-tag',
			name: 'parent',
			label: 'Add a parent',
			excludedIds: ['cat']
		});

		const input = screen.getByLabelText('Add a parent') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: 'cat' } });
		await waitFor(() => expect(screen.getByRole('option', { name: 'cats' })).toBeTruthy());
		expect(screen.queryByRole('option', { name: /cat alias/ })).toBeNull();

		await fireEvent.keyDown(input, { key: 'ArrowDown' });
		expect(screen.getByRole('option', { name: 'cats' }).getAttribute('aria-selected')).toBe('true');
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(input.value).toBe('cats');
		expect(screen.queryByRole('listbox')).toBeNull();

		await fireEvent.input(input, { target: { value: 'cat' } });
		await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());
		await fireEvent.keyDown(input, { key: 'Escape' });
		expect(screen.queryByRole('listbox')).toBeNull();
	});

	it('shows a search error and retries on demand', async () => {
		let attempts = 0;
		server.use(
			http.get(`${apiOrigin}/api/tags/search`, () => {
				attempts += 1;
				if (attempts === 1) {
					return HttpResponse.json({ message: 'Search is down.' }, { status: 500 });
				}
				return HttpResponse.json(matches());
			})
		);

		render(TagAutocomplete, {
			id: 'parent-tag',
			name: 'parent',
			label: 'Add a parent'
		});

		const input = screen.getByLabelText('Add a parent') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: 'cat' } });

		await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Search is down.'));
		await fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
		await waitFor(() => expect(screen.getByRole('option', { name: 'cats' })).toBeTruthy());
		expect(attempts).toBe(2);
	});

	it('clears suggestions when the query is emptied', async () => {
		server.use(http.get(`${apiOrigin}/api/tags/search`, () => HttpResponse.json(matches())));

		render(TagAutocomplete, {
			id: 'parent-tag',
			name: 'parent',
			label: 'Add a parent'
		});

		const input = screen.getByLabelText('Add a parent') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: 'cat' } });
		await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());

		await fireEvent.input(input, { target: { value: '' } });
		expect(screen.queryByRole('listbox')).toBeNull();
	});
});
