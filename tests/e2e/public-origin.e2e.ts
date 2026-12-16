import { expect, test } from '@playwright/test';

const publicOrigin = process.env.PUBLIC_ORIGIN ?? 'https://packrat.example.test';
const publicServerURL = 'http://127.0.0.1:4175';

test('accepts an account POST forwarded for the public HTTPS origin', async ({ request }) => {
	const email = `portal-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
	const response = await request.post(`${publicServerURL}/signup`, {
		headers: {
			accept: 'text/html',
			origin: publicOrigin,
			'x-forwarded-proto': 'https',
			'x-forwarded-host': new URL(publicOrigin).host
		},
		form: {
			name: 'Portal Collector',
			email,
			password: 'a-public-origin-password'
		},
		maxRedirects: 0
	});

	expect(response.status()).toBe(303);
	expect(response.headers().location).toBe('/app');
	expect(response.headers()['set-cookie']).toContain('better-auth');
});

test('rejects a cross-site account POST even when the public origin is configured', async ({
	request
}) => {
	const response = await request.post(`${publicServerURL}/signup`, {
		headers: { origin: 'https://evil.example' },
		form: {
			name: 'Cross Site',
			email: `cross-site-${Date.now()}@example.com`,
			password: 'a-cross-site-password'
		},
		maxRedirects: 0
	});

	expect(response.status()).toBe(403);
	expect(await response.text()).toContain('Cross-site POST form submissions are forbidden');
});
