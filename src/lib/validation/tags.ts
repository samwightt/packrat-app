import * as v from 'valibot';

export interface NormalizedTagName {
	/** Display name with a leading `#` removed and whitespace collapsed, keeping the typed case. */
	name: string;
	/** Case-folded comparison key used for uniqueness and lookups. */
	key: string;
}

export function normalizeTagName(raw: string): NormalizedTagName {
	const name = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim();

	return { name, key: name.toLowerCase() };
}

export const tagNameSchema = v.pipe(
	v.string('Enter a tag name.'),
	v.transform(normalizeTagName),
	v.check((tag) => tag.name.length > 0, 'Enter a tag name.')
);

export function slugifyTagName(name: string): string {
	const slug = name
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

	return slug || 'tag';
}

export const TAG_DESCRIPTION_MAX_LENGTH = 1000;

export const tagDescriptionSchema = v.pipe(
	v.string('Enter a description.'),
	v.transform((value) => value.trim()),
	v.maxLength(
		TAG_DESCRIPTION_MAX_LENGTH,
		`Keep the description under ${TAG_DESCRIPTION_MAX_LENGTH} characters.`
	),
	v.transform((value) => (value.length > 0 ? value : null))
);

export const tagSearchQuerySchema = v.object({
	q: v.optional(
		v.pipe(
			v.string('The search term must be a string.'),
			v.maxLength(200, 'Keep the search term under 200 characters.')
		)
	)
});
