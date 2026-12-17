import { describe, expect, it } from 'vite-plus/test';
import { normalizeTagName, slugifyTagName } from './tags';

describe('normalizeTagName', () => {
	it('keeps the typed case and internal spacing in the display name', () => {
		expect(normalizeTagName('New York')).toEqual({ name: 'New York', key: 'new york' });
	});

	it('trims whitespace, strips a leading #, and collapses runs of whitespace', () => {
		expect(normalizeTagName('  #New   York  ')).toEqual({ name: 'New York', key: 'new york' });
		expect(normalizeTagName('\t#\n  cats\t')).toEqual({ name: 'cats', key: 'cats' });
	});

	it('only strips a leading hash and keeps hashes inside a name', () => {
		expect(normalizeTagName('C#')).toEqual({ name: 'C#', key: 'c#' });
	});

	it('case-folds for comparison without changing the display name', () => {
		expect(normalizeTagName('  NEW YORK ')).toEqual({
			name: 'NEW YORK',
			key: 'new york'
		});
	});

	it('normalizes a blank name to an empty key', () => {
		expect(normalizeTagName(' #  ')).toEqual({ name: '', key: '' });
	});
});

describe('slugifyTagName', () => {
	it('builds a lowercase URL slug from the display name', () => {
		expect(slugifyTagName('New York')).toBe('new-york');
		expect(slugifyTagName('Café au lait')).toBe('cafe-au-lait');
		expect(slugifyTagName('C++')).toBe('c');
	});

	it('falls back to a placeholder when no ASCII characters remain', () => {
		expect(slugifyTagName('日本語')).toBe('tag');
	});
});
