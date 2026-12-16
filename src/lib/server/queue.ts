import type { PGlite } from '@electric-sql/pglite';
import type { PgBoss, SendOptions, WorkOptions } from 'pg-boss';

export const JOB_NAMES = {
	systemCheck: 'system.check'
} as const;

export interface JobDefinitions {
	[JOB_NAMES.systemCheck]: {
		data: { requestedAt: string };
		output: { requestedAt: string; checkedAt: string };
	};
}

export type JobName = keyof JobDefinitions;

type QueueConnection =
	| { connectionString: string; schema?: string }
	| { pglite: PGlite; schema?: string };

export async function createQueue(connection: QueueConnection): Promise<PgBoss> {
	const { PgBoss, fromPglite } = await import('pg-boss');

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
	const boss = await createQueue(connection);
	await boss.start();
	await boss.createQueue(JOB_NAMES.systemCheck, {
		retryLimit: 3,
		retryDelay: 5,
		retryBackoff: true
	});
	return boss;
}

export async function sendJob<K extends JobName>(
	boss: PgBoss,
	name: K,
	data: JobDefinitions[K]['data'],
	options?: SendOptions
): Promise<string> {
	const id = await boss.send(name, data, options);
	if (!id) throw new Error(`Queue rejected the ${name} job`);
	return id;
}

export async function registerWorker<K extends JobName>(
	boss: PgBoss,
	name: K,
	options: WorkOptions,
	handler: (data: JobDefinitions[K]['data']) => Promise<JobDefinitions[K]['output']>
): Promise<string> {
	return boss.work<JobDefinitions[K]['data'], JobDefinitions[K]['output']>(
		name,
		options,
		async ([job]) => handler(job.data)
	);
}

export function enqueueSystemCheck(
	boss: PgBoss,
	requestedAt = new Date().toISOString()
): Promise<string> {
	return sendJob(boss, JOB_NAMES.systemCheck, { requestedAt }, { singletonKey: 'system-check' });
}

export async function registerWorkers(boss: PgBoss): Promise<void> {
	await registerWorker(
		boss,
		JOB_NAMES.systemCheck,
		{ pollingIntervalSeconds: 0.5 },
		async ({ requestedAt }) => ({
			requestedAt,
			checkedAt: new Date().toISOString()
		})
	);
}
