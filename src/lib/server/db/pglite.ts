import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './schema';

interface Journal {
	entries: Array<{ tag: string }>;
}

let templatePromise: Promise<Blob> | undefined;

async function migrationFingerprint(): Promise<string> {
	const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8')) as Journal;
	const hash = createHash('sha256');

	for (const entry of journal.entries) {
		hash.update(await readFile(`drizzle/${entry.tag}.sql`));
	}

	return hash.digest('hex');
}

async function buildTemplate(): Promise<Blob> {
	const client = new PGlite();
	await client.waitReady;

	const db = drizzle(client, { schema });
	await migrate(db, { migrationsFolder: 'drizzle' });

	const template = await client.dumpDataDir('gzip');
	await client.close();
	return template;
}

async function loadTemplate(): Promise<Blob> {
	const path = join(tmpdir(), `packrat-pglite-${await migrationFingerprint()}.tar.gz`);

	try {
		return new Blob([await readFile(path)]);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}

	const template = await buildTemplate();
	const bytes = Buffer.from(await template.arrayBuffer());
	const stagedPath = `${path}.${process.pid}.tmp`;

	await mkdir(tmpdir(), { recursive: true });
	await writeFile(stagedPath, bytes);
	await rename(stagedPath, path);

	return template;
}

function getTemplate(): Promise<Blob> {
	templatePromise ??= loadTemplate();
	return templatePromise;
}

export async function createPgliteDatabase() {
	const client = new PGlite({ loadDataDir: await getTemplate() });
	await client.waitReady;

	return {
		driver: 'pglite' as const,
		db: drizzle(client, { schema }),
		client,
		close: () => client.close()
	};
}

export async function resetPgliteDatabase(client: PGlite): Promise<void> {
	const { rows } = await client.query<{ tablename: string }>(
		"SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
	);
	if (rows.length === 0) return;

	const tables = rows.map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`).join(', ');
	await client.exec(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}
