import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import { libraryPageQuerySchema } from './library';

describe('library page query validation', () => {
	it('accepts a missing or non-empty cursor', () => {
		expect(v.safeParse(libraryPageQuerySchema, {}).success).toBe(true);
		expect(v.safeParse(libraryPageQuerySchema, { cursor: 'abc_123-xyz' }).success).toBe(true);
	});

	it('rejects empty and oversized cursors', () => {
		expect(v.safeParse(libraryPageQuerySchema, { cursor: '' }).success).toBe(false);
		expect(v.safeParse(libraryPageQuerySchema, { cursor: 'a'.repeat(1025) }).success).toBe(false);
	});
});
