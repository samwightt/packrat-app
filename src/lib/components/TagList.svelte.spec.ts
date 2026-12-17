import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import type { TagListItem } from '#lib/tags.ts';
import TagList from './TagList.svelte';

function tag(overrides: Partial<TagListItem> = {}): TagListItem {
	return {
		id: 'tag-1',
		name: 'Cats',
		slug: 'cats',
		description: null,
		aliases: [],
		...overrides
	};
}

describe('TagList', () => {
	it('shows an empty state before any tags exist', () => {
		render(TagList, { tags: [] });

		expect(screen.getByRole('heading', { name: 'No tags yet.' })).toBeTruthy();
		expect(screen.queryByRole('searchbox')).toBeNull();
	});

	it('lists tags with aliases and links to each tag page', () => {
		render(TagList, {
			tags: [
				tag({
					id: 'cats',
					name: 'Cats',
					slug: 'cats',
					aliases: [{ id: 'a1', name: 'Kittens' }]
				}),
				tag({ id: 'dogs', name: 'Dogs', slug: 'dogs' })
			]
		});

		expect(screen.getByText('2 tags')).toBeTruthy();
		const tags = screen.getByRole('list', { name: 'Tags' });
		const links = tags.querySelectorAll('a');
		expect(links).toHaveLength(2);
		expect(links[0]?.getAttribute('href')).toBe('/tags/cats');
		expect(links[0]?.textContent).toContain('Cats');
		expect(links[0]?.textContent).toContain('also known as Kittens');
		expect(links[1]?.getAttribute('href')).toBe('/tags/dogs');
	});

	it('filters as you type by name and alias, case-insensitively', async () => {
		render(TagList, {
			tags: [
				tag({
					id: 'cats',
					name: 'Cats',
					slug: 'cats',
					aliases: [{ id: 'a1', name: 'Kittens' }]
				}),
				tag({ id: 'dogs', name: 'Dogs', slug: 'dogs' })
			]
		});

		const filter = screen.getByLabelText('Filter tags');
		await fireEvent.input(filter, { target: { value: 'KIT' } });

		expect(screen.getByText('1 of 2')).toBeTruthy();
		const links = screen.getByRole('list', { name: 'Tags' }).querySelectorAll('a');
		expect(links).toHaveLength(1);
		expect(links[0]?.textContent).toContain('Cats');

		await fireEvent.input(filter, { target: { value: 'og' } });
		expect(screen.getByRole('list', { name: 'Tags' }).textContent).toContain('Dogs');
		expect(screen.getByRole('list', { name: 'Tags' }).textContent).not.toContain('Cats');
	});

	it('shows a no-matches state and clears the filter', async () => {
		render(TagList, { tags: [tag()] });

		const filter = screen.getByLabelText('Filter tags');
		await fireEvent.input(filter, { target: { value: 'birds' } });

		expect(screen.getByText('No tags match “birds”.')).toBeTruthy();
		expect(screen.queryByRole('list', { name: 'Tags' })).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
		expect((filter as HTMLInputElement).value).toBe('');
		expect(screen.getByRole('list', { name: 'Tags' }).textContent).toContain('Cats');
	});
});
