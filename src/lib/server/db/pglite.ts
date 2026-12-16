import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';

/** Creates an isolated PGlite database with all committed migrations applied. */
export async function createTestDatabase() {
	const client = new PGlite();
	await client.waitReady;

	const db = drizzle(client, { schema });
	await migrate(db, { migrationsFolder: 'drizzle' });

	return {
		db,
		client,
		close: () => client.close()
	};
}
