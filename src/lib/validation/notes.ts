import * as v from 'valibot';

export const MAX_NOTE_TITLE_LENGTH = 500;
export const MAX_NOTE_BODY_LENGTH = 1_000_000;

const titleField = v.pipe(
	v.nullable(v.string('The title must be text.')),
	v.transform((value) => {
		if (value === null) return null;
		const trimmed = value.trim();
		return trimmed.length > 0 ? trimmed : null;
	}),
	v.check(
		(value) => value === null || value.length <= MAX_NOTE_TITLE_LENGTH,
		`Keep the title under ${MAX_NOTE_TITLE_LENGTH} characters.`
	)
);

const bodyField = v.pipe(
	v.string('The note body must be text.'),
	v.maxLength(MAX_NOTE_BODY_LENGTH, 'That note is too large to save.')
);

const expectedUpdatedAtField = v.pipe(
	v.string('The note timestamp is required.'),
	v.regex(
		/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
		'The note timestamp must be an ISO date.'
	),
	v.transform((value) => new Date(value)),
	v.check((value) => !Number.isNaN(value.getTime()), 'The note timestamp is not valid.')
);

export const noteCreateSchema = v.object({
	title: v.optional(titleField, null),
	body: v.optional(bodyField, '')
});

export const noteUpdateSchema = v.object({
	title: v.optional(titleField),
	body: v.optional(bodyField),
	expectedUpdatedAt: expectedUpdatedAtField
});

export type NoteCreateInput = v.InferOutput<typeof noteCreateSchema>;
export type NoteUpdateInput = v.InferOutput<typeof noteUpdateSchema>;
