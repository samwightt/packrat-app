import type { PGlite } from '@electric-sql/pglite';
import type { PgBoss, SendOptions, WorkOptions } from 'pg-boss';

export const JOB_NAMES = {
	systemCheck: 'system.check',
	imageProcess: 'image.process',
	imageCleanupPending: 'image.cleanup-pending'
} as const;

export const PENDING_IMAGE_CLEANUP_CRON = '0 * * * *';

export interface JobDefinitions {
	[JOB_NAMES.systemCheck]: {
		data: { requestedAt: string };
		output: { requestedAt: string; checkedAt: string };
	};
	[JOB_NAMES.imageProcess]: {
		data: { itemId: string; ownerId: string };
		output: { itemId: string };
	};
	[JOB_NAMES.imageCleanupPending]: {
		data: Record<string, never>;
		output: { deleted: number };
	};
}

export type JobName = keyof JobDefinitions;

type QueueConnection =
	| { connectionString: string; schema?: string }
	| { pglite: PGlite; schema?: string };

export interface WorkerHandlers {
	cleanupPendingImages: () => Promise<{ deleted: number }>;
}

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
	await boss.createQueue(JOB_NAMES.imageProcess, {
		retryLimit: 3,
		retryDelay: 5,
		retryBackoff: true
	});
	await boss.createQueue(JOB_NAMES.imageCleanupPending, {
		retryLimit: 3,
		retryDelay: 5,
		retryBackoff: true
	});
	await boss.schedule(JOB_NAMES.imageCleanupPending, PENDING_IMAGE_CLEANUP_CRON, {});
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

export function enqueueImageProcess(
	boss: PgBoss,
	itemId: string,
	ownerId: string
): Promise<string> {
	return sendJob(boss, JOB_NAMES.imageProcess, { itemId, ownerId }, { singletonKey: itemId });
}

export async function registerWorkers(boss: PgBoss, handlers: WorkerHandlers): Promise<void> {
	await registerWorker(
		boss,
		JOB_NAMES.systemCheck,
		{ pollingIntervalSeconds: 0.5 },
		async ({ requestedAt }) => ({
			requestedAt,
			checkedAt: new Date().toISOString()
		})
	);

	// Image processing (#7) replaces this placeholder handler.
	await registerWorker(
		boss,
		JOB_NAMES.imageProcess,
		{ pollingIntervalSeconds: 0.5 },
		async ({ itemId }) => ({ itemId })
	);

	await registerWorker(
		boss,
		JOB_NAMES.imageCleanupPending,
		{ pollingIntervalSeconds: 0.5 },
		async () => handlers.cleanupPendingImages()
	);
}
