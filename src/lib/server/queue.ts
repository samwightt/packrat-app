import type { PGlite } from '@electric-sql/pglite';
import { PgBoss, fromPglite } from 'pg-boss';

export const QUEUE_NAMES = {
	systemCheck: 'system.check'
} as const;

export type JobPayloads = {
	[QUEUE_NAMES.systemCheck]: {
		requestedAt: string;
	};
};

type QueueConnection =
	| { connectionString: string; schema?: string }
	| { pglite: PGlite; schema?: string };

export function createQueue(connection: QueueConnection): PgBoss {
	if ('pglite' in connection) {
		return new PgBoss({
			backend: 'pglite',
			db: fromPglite(connection.pglite),
			schema: connection.schema ?? 'pgboss'
		});
	}

	return new PgBoss({
		connectionString: connection.connectionString,
		schema: connection.schema ?? 'pgboss'
	});
}

export async function startQueue(connection: QueueConnection): Promise<PgBoss> {
	const boss = createQueue(connection);
	await boss.start();
	await boss.createQueue(QUEUE_NAMES.systemCheck, {
		retryLimit: 3,
		retryDelay: 5,
		retryBackoff: true
	});
	return boss;
}

export async function enqueueSystemCheck(
	boss: PgBoss,
	requestedAt = new Date().toISOString()
): Promise<string> {
	const id = await boss.send(
		QUEUE_NAMES.systemCheck,
		{ requestedAt } satisfies JobPayloads[typeof QUEUE_NAMES.systemCheck],
		{ singletonKey: 'system-check' }
	);

	if (!id) throw new Error('Queue rejected the system check job');
	return id;
}

export async function registerWorkers(boss: PgBoss): Promise<void> {
	await boss.work<JobPayloads[typeof QUEUE_NAMES.systemCheck]>(
		QUEUE_NAMES.systemCheck,
		{ pollingIntervalSeconds: 0.5 },
		async ([job]) => ({
			requestedAt: job.data.requestedAt,
			checkedAt: new Date().toISOString()
		})
	);
}
