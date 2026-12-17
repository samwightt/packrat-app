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
