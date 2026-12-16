import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import { signInSchema, signUpSchema } from './auth';

describe('signUpSchema', () => {
	it('accepts a valid account and normalizes through the action boundary', () => {
		const result = v.safeParse(signUpSchema, {
			name: 'Ada Collector',
			email: 'ada@example.com',
			password: 'a-quiet-place-to-keep-things'
		});

		expect(result.success).toBe(true);
	});

	it('rejects an invalid email', () => {
		const result = v.safeParse(signUpSchema, {
			name: 'Ada Collector',
			email: 'ada@',
			password: 'a-quiet-place-to-keep-things'
		});

		expect(result.success).toBe(false);
	});

	it('rejects a short password', () => {
		const result = v.safeParse(signUpSchema, {
			name: 'Ada Collector',
			email: 'ada@example.com',
			password: 'short'
		});

		expect(result.success).toBe(false);
	});
});

describe('signInSchema', () => {
	it('requires a valid email and a password', () => {
		expect(
			v.safeParse(signInSchema, { email: 'ada@example.com', password: 'secret' }).success
		).toBe(true);
		expect(v.safeParse(signInSchema, { email: 'ada@', password: '' }).success).toBe(false);
	});
});
