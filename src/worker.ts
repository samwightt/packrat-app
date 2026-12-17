import { createDatabase } from './lib/server/db/factory.ts';
import { cleanupStalePendingImages } from './lib/server/image-cleanup.ts';
import { registerWorkers, startQueue } from './lib/server/queue.ts';
import { Storage } from './lib/server/storage.ts';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to run the worker');

function required(name: string): string {
	const value = process.env[name]?.trim();
	if (!value) throw new Error(`${name} is required to run the worker`);
	return value;
}

const storage = new Storage({
	endpoint: required('RUSTFS_ENDPOINT'),
	region: required('RUSTFS_REGION'),
	accessKeyId: required('RUSTFS_ACCESS_KEY_ID'),
	secretAccessKey: required('RUSTFS_SECRET_ACCESS_KEY'),
	bucket: required('RUSTFS_BUCKET')
});
const connection = await createDatabase({ driver: 'postgres', connectionString });
const boss = await startQueue({ connectionString });
await registerWorkers(boss, {
	cleanupPendingImages: () => cleanupStalePendingImages(connection.db, storage)
});

console.log('Packrat queue worker is listening');

async function shutdown() {
	await boss.stop({ graceful: true, close: true });
	await connection.close();
	process.exit(0);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
