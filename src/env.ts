import { defineEnvVars } from '@sveltejs/kit/env';

type DatabaseDriver = 'postgres' | 'pglite';

const optional = (value: string | undefined) => {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
};

const databaseDriver = (value: string | undefined): DatabaseDriver => {
	if (!value || value === 'postgres') return 'postgres';
	if (value === 'pglite') return 'pglite';
	throw new Error("DATABASE_DRIVER must be either 'postgres' or 'pglite'");
};

export const variables = defineEnvVars({
	DATABASE_DRIVER: {
		description: "Database driver to use. Defaults to 'postgres'; tests use 'pglite'.",
		schema: databaseDriver
	},
	DATABASE_URL: {
		description:
			'PostgreSQL connection string used by the app and queue worker. Required unless DATABASE_DRIVER is pglite.',
		schema: optional
	},
	PGLITE_TEST_MODE: {
		description: 'Enables the test-only PGlite reset endpoint for browser tests.',
		schema: (value) => value === 'true'
	},
	ORIGIN: {
		description:
			'The public app origin, for example `https://packrat.example`. Must match the HTTPS URL users visit when deployed behind a reverse proxy.'
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret used to sign sessions. Use at least 32 random characters in production.'
	},
	RUSTFS_ENDPOINT: {
		description: 'Base URL of the RustFS S3 API, for example `http://localhost:9000`.'
	},
	RUSTFS_REGION: {
		description: 'S3 signing region for RustFS.'
	},
	RUSTFS_ACCESS_KEY_ID: {
		description: 'Access key for the Packrat RustFS bucket.'
	},
	RUSTFS_SECRET_ACCESS_KEY: {
		description: 'Secret key for the Packrat RustFS bucket.'
	},
	RUSTFS_BUCKET: {
		description: 'Bucket holding original saved files and generated previews.'
	},
	STORAGE_WEBHOOK_TOKEN: {
		description:
			'Bearer token RustFS sends with upload webhook notifications to /api/storage/events.'
	}
});
