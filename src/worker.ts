import { registerWorkers, startQueue } from './lib/server/queue.ts';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to run the worker');

const boss = await startQueue({ connectionString });
await registerWorkers(boss);

console.log('Packrat queue worker is listening');

async function shutdown() {
	await boss.stop({ graceful: true, close: true });
	process.exit(0);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
