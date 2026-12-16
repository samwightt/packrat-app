import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

const publicOrigin = process.env.PUBLIC_ORIGIN ?? 'https://packrat.example.test';
const publicServerURL = 'http://127.0.0.1:4175';

test('accepts an account POST forwarded for the public HTTPS origin', async ({ request }) => {
	const testUser = testUserFactory.build();
	const response = await request.post(`${publicServerURL}/signup`, {
		headers: {
			accept: 'text/html',
			origin: publicOrigin,
			'x-forwarded-proto': 'https',
			'x-forwarded-host': new URL(publicOrigin).host
		},
		form: {
			name: testUser.name,
			email: testUser.email,
			password: testUser.password
		},
		maxRedirects: 0
	});

	expect(response.status()).toBe(303);
	expect(response.headers().location).toBe('/');
	expect(response.headers()['set-cookie']).toContain('better-auth');
});

test('rejects a cross-site account POST even when the public origin is configured', async ({
	request
}) => {
	const testUser = testUserFactory.build();
	const response = await request.post(`${publicServerURL}/signup`, {
		headers: { origin: 'https://evil.example' },
		form: {
			name: testUser.name,
			email: testUser.email,
			password: testUser.password
		},
		maxRedirects: 0
	});

	expect(response.status()).toBe(403);
	expect(await response.text()).toContain('Cross-site POST form submissions are forbidden');
});
