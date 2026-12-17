import type { PgBoss } from 'pg-boss';
import { DATABASE_URL } from '$app/env/private';
import { enqueueImageProcess, startQueue } from './queue';

let queuePromise: Promise<PgBoss> | undefined;

function connect(): Promise<PgBoss> {
	if (!DATABASE_URL) {
		throw new Error('DATABASE_URL is required to enqueue storage jobs');
	}
	return startQueue({ connectionString: DATABASE_URL });
}

export function getQueue(): Promise<PgBoss> {
	if (!queuePromise) {
		queuePromise = connect().catch((error) => {
			queuePromise = undefined;
			throw error;
		});
	}
	return queuePromise;
}

export async function enqueueImageProcessJob(itemId: string, ownerId: string): Promise<string> {
	const boss = await getQueue();
	return enqueueImageProcess(boss, itemId, ownerId);
}
