import { fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import { TagNameConflictError, TagRepository } from '#lib/server/tags.ts';
import { tagNameSchema } from '#lib/validation/tags.ts';
import type { Actions, PageServerLoad } from './$types';

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

export const load: PageServerLoad = async ({ parent }) => {
	const { user } = await parent();
	const tags = await new TagRepository(db).listTagsWithAliases(user.id);

	return {
		tags: tags.map((tag) => ({
			id: tag.id,
			name: tag.name,
			slug: tag.slug,
			description: tag.description,
			aliases: tag.aliases.map((alias) => ({ id: alias.id, name: alias.name }))
		}))
	};
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const rawName = text(form.get('name'));
		const parsed = v.safeParse(tagNameSchema, rawName);
		if (!parsed.success) {
			return fail(400, {
				action: 'create' as const,
				name: rawName,
				error: parsed.issues[0]?.message ?? 'Enter a tag name.',
				conflictingTag: null
			});
		}

		const repository = new TagRepository(db);
		let created;
		try {
			created = await repository.createTag(user.id, { name: parsed.output.name });
		} catch (error) {
			if (error instanceof TagNameConflictError) {
				return fail(400, {
					action: 'create' as const,
					name: rawName,
					error: error.message,
					conflictingTag: {
						name: error.conflictingTag.name,
						slug: error.conflictingTag.slug
					}
				});
			}
			throw error;
		}

		redirect(303, `/tags/${created.slug}`);
	}
};
