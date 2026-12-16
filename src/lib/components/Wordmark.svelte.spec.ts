import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import Wordmark from './Wordmark.svelte';

describe('Wordmark', () => {
	it('links to the home page with an accessible name', async () => {
		render(Wordmark);

		const link = screen.getByRole('link', { name: 'Packrat home' });
		expect(link.getAttribute('href')).toBe('/');
		expect(screen.getByText('Packrat')).toBeTruthy();
	});
});
