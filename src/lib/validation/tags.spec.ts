import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import {
	normalizeTagName,
	slugifyTagName,
	tagDescriptionSchema,
	tagNameSchema,
	tagSearchQuerySchema
} from './tags';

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

describe('tagNameSchema', () => {
	it('validates and normalizes a tag name', () => {
		expect(v.parse(tagNameSchema, '  #New   York  ')).toEqual({
			name: 'New York',
			key: 'new york'
		});
	});

	it('rejects a blank or hash-only name', () => {
		expect(v.safeParse(tagNameSchema, '   ').success).toBe(false);
		const result = v.safeParse(tagNameSchema, ' #  ');
		expect(result.success).toBe(false);
		if (!result.success) expect(result.issues[0]?.message).toBe('Enter a tag name.');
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

describe('tagDescriptionSchema', () => {
	it('trims a plain-text description and treats blank text as no description', () => {
		expect(v.parse(tagDescriptionSchema, '  Visits to family  ')).toBe('Visits to family');
		expect(v.parse(tagDescriptionSchema, '   ')).toBeNull();
		expect(v.parse(tagDescriptionSchema, '')).toBeNull();
	});

	it('rejects descriptions longer than the limit', () => {
		const result = v.safeParse(tagDescriptionSchema, 'a'.repeat(1001));
		expect(result.success).toBe(false);
		if (!result.success)
			expect(result.issues[0]?.message).toBe('Keep the description under 1000 characters.');
	});
});

describe('tagSearchQuerySchema', () => {
	it('accepts an omitted search term and rejects an overlong one', () => {
		expect(v.parse(tagSearchQuerySchema, {})).toEqual({});
		expect(v.parse(tagSearchQuerySchema, { q: 'cats' })).toEqual({ q: 'cats' });
		expect(v.safeParse(tagSearchQuerySchema, { q: 'a'.repeat(201) }).success).toBe(false);
	});
});
