import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { db } from '#lib/server/db/index.ts';
import {
	TagCycleError,
	TagNameConflictError,
	TagNotFoundError,
	TagRepository
} from '#lib/server/tags.ts';
import { tagDescriptionSchema, tagNameSchema } from '#lib/validation/tags.ts';
import type { Actions, PageServerLoad } from './$types';

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

function conflictDetails(error: TagNameConflictError) {
	return {
		name: error.conflictingTag.name,
		slug: error.conflictingTag.slug
	};
}

export const load: PageServerLoad = async ({ params, parent }) => {
	const { user } = await parent();
	const repository = new TagRepository(db);
	const tag = await repository.getTagBySlug(user.id, params.slug);
	if (!tag) error(404, 'Tag not found');

	const [aliases, parents, children] = await Promise.all([
		repository.getAliases(user.id, tag.id),
		repository.getParents(user.id, tag.id),
		repository.getChildren(user.id, tag.id)
	]);

	return {
		tag: {
			id: tag.id,
			name: tag.name,
			slug: tag.slug,
			description: tag.description
		},
		aliases: aliases.map((alias) => ({ id: alias.id, name: alias.name })),
		parents: parents.map((parent) => ({
			id: parent.id,
			name: parent.name,
			slug: parent.slug
		})),
		children: children.map((child) => ({
			id: child.id,
			name: child.name,
			slug: child.slug
		}))
	};
};

export const actions: Actions = {
	rename: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const rawName = text(form.get('name'));
		const parsed = v.safeParse(tagNameSchema, rawName);
		if (!parsed.success) {
			return fail(400, {
				action: 'rename' as const,
				name: rawName,
				error: parsed.issues[0]?.message ?? 'Enter a tag name.',
				conflictingTag: null
			});
		}

		const repository = new TagRepository(db);
		let updated;
		try {
			updated = await repository.renameTag(user.id, tagId, parsed.output.name);
		} catch (caught) {
			if (caught instanceof TagNameConflictError) {
				return fail(400, {
					action: 'rename' as const,
					name: rawName,
					error: caught.message,
					conflictingTag: conflictDetails(caught)
				});
			}
			throw caught;
		}

		if (!updated) {
			return fail(404, {
				action: 'rename' as const,
				name: rawName,
				error: 'That tag no longer exists.',
				conflictingTag: null
			});
		}

		redirect(303, `/tags/${updated.slug}`);
	},

	description: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const rawDescription = text(form.get('description'));
		const parsed = v.safeParse(tagDescriptionSchema, rawDescription);
		if (!parsed.success) {
			return fail(400, {
				action: 'description' as const,
				description: rawDescription,
				error: parsed.issues[0]?.message ?? 'Check the description.'
			});
		}

		const repository = new TagRepository(db);
		const updated = await repository.setTagDescription(user.id, tagId, parsed.output);
		if (!updated) {
			return fail(404, {
				action: 'description' as const,
				description: rawDescription,
				error: 'That tag no longer exists.'
			});
		}

		return {
			action: 'description' as const,
			description: updated.description ?? '',
			saved: true
		};
	},

	addAlias: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const rawName = text(form.get('name'));
		const parsed = v.safeParse(tagNameSchema, rawName);
		if (!parsed.success) {
			return fail(400, {
				action: 'addAlias' as const,
				name: rawName,
				error: parsed.issues[0]?.message ?? 'Enter an alias.',
				conflictingTag: null
			});
		}

		const repository = new TagRepository(db);
		let alias;
		try {
			alias = await repository.addAlias(user.id, tagId, parsed.output.name);
		} catch (caught) {
			if (caught instanceof TagNameConflictError) {
				return fail(400, {
					action: 'addAlias' as const,
					name: rawName,
					error: caught.message,
					conflictingTag: conflictDetails(caught)
				});
			}
			throw caught;
		}

		if (!alias) {
			return fail(404, {
				action: 'addAlias' as const,
				name: rawName,
				error: 'That tag no longer exists.',
				conflictingTag: null
			});
		}

		return { action: 'addAlias' as const };
	},

	removeAlias: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const aliasId = text(form.get('aliasId'));
		const removed = await new TagRepository(db).removeAlias(user.id, tagId, aliasId);
		if (!removed) {
			return fail(404, {
				action: 'removeAlias' as const,
				error: 'That alias was already removed.'
			});
		}

		return { action: 'removeAlias' as const };
	},

	addParent: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const rawParent = text(form.get('parent'));
		const parsed = v.safeParse(tagNameSchema, rawParent);
		if (!parsed.success) {
			return fail(400, {
				action: 'addParent' as const,
				parent: rawParent,
				error: parsed.issues[0]?.message ?? 'Enter a parent tag.'
			});
		}

		const repository = new TagRepository(db);
		const parent = await repository.resolveTagName(user.id, parsed.output.name);
		if (!parent) {
			return fail(400, {
				action: 'addParent' as const,
				parent: rawParent,
				error: `No tag named “${parsed.output.name}” yet. Choose an existing tag.`
			});
		}

		try {
			await repository.addParent(user.id, tagId, parent.id);
		} catch (caught) {
			if (caught instanceof TagCycleError || caught instanceof TagNotFoundError) {
				return fail(400, {
					action: 'addParent' as const,
					parent: rawParent,
					error: caught.message
				});
			}
			throw caught;
		}

		return { action: 'addParent' as const };
	},

	removeParent: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const parentId = text(form.get('parentId'));
		const removed = await new TagRepository(db).removeParent(user.id, tagId, parentId);
		if (!removed) {
			return fail(404, {
				action: 'removeParent' as const,
				error: 'That parent link was already removed.'
			});
		}

		return { action: 'removeParent' as const };
	},

	delete: async ({ request, locals }) => {
		const user = locals.user;
		if (!user) redirect(303, '/signin');

		const form = await request.formData();
		const tagId = text(form.get('tagId'));
		const deleted = await new TagRepository(db).deleteTag(user.id, tagId);
		if (!deleted) {
			return fail(404, {
				action: 'delete' as const,
				error: 'That tag no longer exists.'
			});
		}

		redirect(303, '/tags');
	}
};
