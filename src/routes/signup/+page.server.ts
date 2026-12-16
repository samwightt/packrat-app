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
		const name = text(form.get('name'));
		const email = text(form.get('email')).toLowerCase();
		const password = text(form.get('password'));

		if (!name) return fail(400, { message: 'Tell us what to call you.', name, email });
		if (!email.includes('@')) {
			return fail(400, { message: 'Enter a valid email address.', name, email });
		}
		if (password.length < 8) {
			return fail(400, {
				message: 'Use at least 8 characters for your password.',
				name,
				email
			});
		}

		try {
			await auth.api.signUpEmail({ body: { name, email, password } });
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

		redirect(303, '/app');
	}
};
