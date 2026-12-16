import type { PgDatabase } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Database = PgDatabase<any, typeof schema>;

type PostgresConfig = { driver: 'postgres'; connectionString: string };
type PgliteConfig = { driver: 'pglite' };

export async function createDatabase(config: PostgresConfig): Promise<{
	driver: 'postgres';
	db: ReturnType<typeof drizzlePostgres<typeof schema>>;
	close: () => Promise<void>;
}>;
export async function createDatabase(config: PgliteConfig): Promise<{
	driver: 'pglite';
	db: Awaited<ReturnType<typeof import('./pglite').createPgliteDatabase>>['db'];
	client: Awaited<ReturnType<typeof import('./pglite').createPgliteDatabase>>['client'];
	close: () => Promise<void>;
}>;
export async function createDatabase(config: PostgresConfig | PgliteConfig) {
	if (config.driver === 'pglite') {
		const { createPgliteDatabase } = await import('./pglite');
		return createPgliteDatabase();
	}

	const client = postgres(config.connectionString, { max: 10 });
	return {
		driver: 'postgres' as const,
		db: drizzlePostgres(client, { schema }),
		close: () => client.end({ timeout: 5 })
	};
}
