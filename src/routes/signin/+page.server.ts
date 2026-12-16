import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import * as v from 'valibot';
import { auth } from '#lib/server/auth.ts';
import { signInSchema } from '#lib/validation/auth.ts';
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
		const email = trimmed(form.get('email')).toLowerCase();
		const password = text(form.get('password'));

		const parsed = v.safeParse(signInSchema, { email, password });
		if (!parsed.success) {
			return fail(400, {
				message: parsed.issues[0]?.message ?? 'Check your details.',
				email
			});
		}

		try {
			await auth.api.signInEmail({ body: parsed.output });
		} catch (error) {
			if (error instanceof APIError) {
				return fail(400, {
					message: 'That email and password combination did not work.',
					email
				});
			}
			throw error;
		}

		redirect(303, '/');
	}
};
