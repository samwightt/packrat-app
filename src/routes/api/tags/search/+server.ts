import { json } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { TagRepository } from '#lib/server/tags.ts';
import { tagSearchQuerySchema } from '#lib/validation/tags.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) {
		return json({ message: 'Sign in to search your tags.' }, { status: 401 });
	}

	const rawQuery = url.searchParams.get('q');
	const parsed = v.safeParse(tagSearchQuerySchema, rawQuery === null ? {} : { q: rawQuery });
	if (!parsed.success) {
		return json(
			{ message: parsed.issues[0]?.message ?? 'Check the search term.' },
			{ status: 400 }
		);
	}

	const matches = await new TagRepository(db).searchTagNames(locals.user.id, parsed.output.q ?? '');
	return json({
		matches: matches.map((match) => ({
			tag: { id: match.tag.id, name: match.tag.name, slug: match.tag.slug },
			matchedName: match.matchedName,
			kind: match.kind
		}))
	});
};
