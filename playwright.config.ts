import { defineConfig, devices } from '@playwright/test';

// Keep browser-test servers separate from the long-running preview portal.
const port = 4174;
const baseURL = `http://127.0.0.1:${port}`;
const publicPort = 4175;
const publicServerURL = `http://127.0.0.1:${publicPort}`;
// Represents an HTTPS reverse proxy forwarding to the Node server over HTTP.
// Override with the real portal origin to exercise it directly.
const publicOrigin = process.env.PUBLIC_ORIGIN ?? 'https://packrat.example.test';

export default defineConfig({
	testDir: './tests/e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: false,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	workers: process.env.CI ? 1 : undefined,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL,
		trace: 'on-first-retry',
		screenshot: 'only-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: [
		{
			command: 'pnpm start',
			env: {
				DATABASE_DRIVER: 'pglite',
				PGLITE_TEST_MODE: 'true',
				ORIGIN: baseURL,
				PORT: String(port)
			},
			url: baseURL,
			reuseExistingServer: false,
			timeout: 120_000
		},
		{
			command: 'pnpm start',
			env: {
				DATABASE_DRIVER: 'pglite',
				PGLITE_TEST_MODE: 'true',
				ORIGIN: publicOrigin,
				PORT: String(publicPort)
			},
			url: publicServerURL,
			reuseExistingServer: false,
			timeout: 120_000
		}
	]
});
