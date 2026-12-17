import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import {
	MAX_NOTE_BODY_LENGTH,
	MAX_NOTE_TITLE_LENGTH,
	noteCreateSchema,
	noteUpdateSchema
} from './notes.ts';

describe('note validation', () => {
	it('defaults a create request to an empty note', () => {
		expect(v.parse(noteCreateSchema, {})).toEqual({ title: null, body: '' });
	});

	it('trims titles and treats blank titles as untitled', () => {
		expect(v.parse(noteCreateSchema, { title: '  Groceries  ' })).toEqual({
			title: 'Groceries',
			body: ''
		});
		expect(v.parse(noteCreateSchema, { title: '   ' })).toEqual({ title: null, body: '' });
		expect(
			v.parse(noteUpdateSchema, { title: null, expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })
		).toEqual({
			title: null,
			expectedUpdatedAt: new Date('2026-01-01T00:00:00.000Z')
		});
	});

	it('keeps note body whitespace exactly as written', () => {
		const body = '  first line\n\nsecond line  ';
		expect(v.parse(noteCreateSchema, { body })).toEqual({ title: null, body });
	});

	it('rejects oversized titles and bodies', () => {
		expect(
			v.safeParse(noteCreateSchema, { title: 'a'.repeat(MAX_NOTE_TITLE_LENGTH + 1) }).success
		).toBe(false);
		expect(
			v.safeParse(noteCreateSchema, { body: 'a'.repeat(MAX_NOTE_BODY_LENGTH + 1) }).success
		).toBe(false);
	});

	it('requires a valid ISO timestamp for optimistic concurrency updates', () => {
		expect(v.safeParse(noteUpdateSchema, {}).success).toBe(false);
		expect(v.safeParse(noteUpdateSchema, { expectedUpdatedAt: 'yesterday' }).success).toBe(false);
		expect(
			v.safeParse(noteUpdateSchema, { expectedUpdatedAt: '2026-01-01T00:00:00.000Z' }).success
		).toBe(true);
	});
});
