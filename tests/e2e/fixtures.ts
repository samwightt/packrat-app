import { test as base, expect } from '@playwright/test';

const appOrigin = 'http://127.0.0.1:4174';
const publicOrigin = process.env.PUBLIC_ORIGIN ?? 'https://packrat.example.test';
const publicServer = 'http://127.0.0.1:4175';

export const test = base.extend<{ resetDatabase: void }>({
	resetDatabase: [
		async ({ request }, use) => {
			const appReset = await request.post(`${appOrigin}/api/testing/reset`, {
				headers: { origin: appOrigin }
			});
			expect(appReset.status()).toBe(204);

			const publicReset = await request.post(`${publicServer}/api/testing/reset`, {
				headers: { origin: publicOrigin }
			});
			expect(publicReset.status()).toBe(204);

			await use();
		},
		{ auto: true }
	]
});

export { expect };
