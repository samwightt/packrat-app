import { DATABASE_DRIVER, DATABASE_URL, PGLITE_TEST_MODE } from '$app/env/private';
import { createDatabase } from './factory';

const connection =
	DATABASE_DRIVER === 'pglite'
		? await createDatabase({ driver: 'pglite' })
		: await createDatabase({
				driver: 'postgres',
				connectionString: requireDatabaseUrl()
			});

function requireDatabaseUrl(): string {
	if (!DATABASE_URL) {
		throw new Error('DATABASE_URL is required when DATABASE_DRIVER is postgres');
	}
	return DATABASE_URL;
}

export const db = connection.db;

export async function resetDatabase(): Promise<void> {
	if (!PGLITE_TEST_MODE || connection.driver !== 'pglite') {
		throw new Error('Database reset is only available in PGlite test mode');
	}

	const { resetPgliteDatabase } = await import('./pglite');
	await resetPgliteDatabase(connection.client);
}
