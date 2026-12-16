import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
};

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'PostgreSQL connection string used by the app and the queue worker.'
	},
	ORIGIN: {
		description:
			'The public app origin, for example `https://packrat.example`. Must match the HTTPS URL users visit when deployed behind a reverse proxy.'
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret used to sign sessions. Use at least 32 random characters in production.'
	},
	RUSTFS_ENDPOINT: {
		description: 'Base URL of the RustFS S3 API, for example `http://localhost:9000`.',
		schema: optional
	},
	RUSTFS_REGION: {
		description: 'S3 signing region for RustFS.',
		schema: (value) => value?.trim() || 'us-east-1'
	},
	RUSTFS_ACCESS_KEY_ID: {
		description: 'Access key for the Packrat RustFS bucket.',
		schema: optional
	},
	RUSTFS_SECRET_ACCESS_KEY: {
		description: 'Secret key for the Packrat RustFS bucket.',
		schema: optional
	},
	RUSTFS_BUCKET: {
		description: 'Bucket holding original saved files and generated previews.',
		schema: (value) => value?.trim() || 'packrat'
	}
});
