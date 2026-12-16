import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import * as v from 'valibot';
import { auth } from '#lib/server/auth.ts';
import { signUpSchema } from '#lib/validation/auth.ts';
import type { Actions, PageServerLoad } from './$types';

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');
const trimmed = (value: FormDataEntryValue | null) => text(value).trim();

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/');
	return {};
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const name = trimmed(form.get('name'));
		const email = trimmed(form.get('email')).toLowerCase();
		const password = text(form.get('password'));

		const parsed = v.safeParse(signUpSchema, { name, email, password });
		if (!parsed.success) {
			return fail(400, {
				message: parsed.issues[0]?.message ?? 'Check your details.',
				name,
				email
			});
		}

		try {
			await auth.api.signUpEmail({ body: parsed.output });
		} catch (error) {
			if (error instanceof APIError) {
				return fail(400, {
					message: error.message || 'Could not create the account.',
					name,
					email
				});
			}
			throw error;
		}

		redirect(303, '/');
	}
};
