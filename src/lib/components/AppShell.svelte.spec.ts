import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vite-plus/test';
import AppShell from './AppShell.svelte';

const children = createRawSnippet(() => ({
	render: () => '<p>Library content</p>'
}));

const user = {
	name: 'Ada Lovelace',
	email: 'ada@example.com'
};

describe('AppShell', () => {
	it('renders the wordmark, active Library navigation, and page content', () => {
		render(AppShell, { user, currentPath: '/', children });

		expect(screen.getByRole('link', { name: 'Packrat home' }).getAttribute('href')).toBe('/');
		const nav = screen.getByRole('navigation', { name: 'Main' });
		const library = nav.querySelector('a');
		expect(library?.textContent).toBe('Library');
		expect(library?.getAttribute('href')).toBe('/');
		expect(library?.getAttribute('aria-current')).toBe('page');
		const tags = nav.querySelectorAll('a')[1];
		expect(tags?.textContent?.trim()).toBe('Tags');
		expect(tags?.getAttribute('href')).toBe('/tags');
		expect(tags?.getAttribute('aria-current')).toBeNull();
		expect(screen.getByText('Library content')).toBeTruthy();
	});

	it('only marks Library active on the library route', () => {
		render(AppShell, { user, currentPath: '/trash', children });

		const library = screen.getByRole('link', { name: 'Library' });
		expect(library.getAttribute('aria-current')).toBeNull();
	});

	it('marks Tags active on tag management routes', () => {
		render(AppShell, { user, currentPath: '/tags/cats', children });

		const tags = screen.getByRole('link', { name: 'Tags' });
		expect(tags.getAttribute('aria-current')).toBe('page');
		const library = screen.getByRole('link', { name: 'Library' });
		expect(library.getAttribute('aria-current')).toBeNull();
	});

	it('shows the account identity and initial', () => {
		const { container } = render(AppShell, { user, currentPath: '/', children });

		expect(screen.getByText('Ada Lovelace')).toBeTruthy();
		expect(screen.getByText('ada@example.com')).toBeTruthy();
		expect(container.querySelector('.avatar')?.textContent).toBe('A');
	});

	it('falls back to a P initial when the account name is blank', () => {
		const { container } = render(AppShell, {
			user: { name: '   ', email: 'person@example.com' },
			currentPath: '/',
			children
		});

		expect(container.querySelector('.avatar')?.textContent).toBe('P');
	});

	it('renders a sign-out form that posts to the sign-out endpoint', () => {
		render(AppShell, { user, currentPath: '/', children });

		const button = screen.getByRole('button', { name: 'Sign out' });
		expect(button.getAttribute('type')).toBe('submit');
		const form = button.closest('form');
		expect(form?.getAttribute('method')).toBe('post');
		expect(form?.getAttribute('action')).toBe('/signout');
	});
});
