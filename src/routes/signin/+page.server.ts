import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { auth } from '#lib/server/auth.ts';
import type { Actions, PageServerLoad } from './$types';

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value.trim() : '');

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/app');
	return {};
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const email = text(form.get('email')).toLowerCase();
		const password = text(form.get('password'));

		if (!email || !password) {
			return fail(400, { message: 'Enter your email and password.', email });
		}

		try {
			await auth.api.signInEmail({ body: { email, password } });
		} catch (error) {
			if (error instanceof APIError) {
				return fail(400, { message: 'That email and password combination did not work.', email });
			}
			throw error;
		}

		redirect(303, '/app');
	}
};
