import * as v from 'valibot';

export const signUpSchema = v.object({
	name: v.pipe(
		v.string(),
		v.minLength(1, 'Tell us what to call you.'),
		v.maxLength(100, 'Keep your name under 100 characters.')
	),
	email: v.pipe(v.string(), v.email('Enter a valid email address.')),
	password: v.pipe(
		v.string(),
		v.minLength(8, 'Use at least 8 characters for your password.'),
		v.maxLength(128, 'Use 128 characters or fewer for your password.')
	)
});

export const signInSchema = v.object({
	email: v.pipe(v.string(), v.email('Enter a valid email address.')),
	password: v.pipe(v.string(), v.minLength(1, 'Enter your password.'))
});
