import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { PgBoss } from 'pg-boss';
import { createDatabase } from './db/factory';
import {
	enqueueImageProcess,
	enqueueSystemCheck,
	JOB_NAMES,
	PENDING_IMAGE_CLEANUP_CRON,
	registerWorkers,
	startQueue
} from './queue';

const noopHandlers = { cleanupPendingImages: async () => ({ deleted: 0 }) };

let close: (() => Promise<void>) | undefined;
let boss: PgBoss | undefined;

afterEach(async () => {
	await boss?.stop({ graceful: true, close: true });
	await close?.();
	boss = undefined;
	close = undefined;
});

describe('pg-boss queue foundation', () => {
	it('enqueues and processes the queue smoke job on PGlite', async () => {
		const connection = await createDatabase({ driver: 'pglite' });
		close = connection.close;
		const queueBoss = await startQueue({ pglite: connection.client, schema: 'pgboss_test' });
		boss = queueBoss;
		await registerWorkers(queueBoss, noopHandlers);

		const queue = JOB_NAMES.systemCheck;
		const jobId = await enqueueSystemCheck(queueBoss, '2026-01-01T00:00:00.000Z');
		expect(jobId).toBeTruthy();

		await expect
			.poll(
				async () => {
					const [job] = await queueBoss.findJobs<{ requestedAt: string }>(queue, {
						id: jobId
					});
					return job?.state;
				},
				{ timeout: 8_000, interval: 100 }
			)
			.toBe('completed');

		const [completed] = await queueBoss.findJobs<{ requestedAt: string }>(queue, { id: jobId });
		expect(completed?.output).toMatchObject({
			requestedAt: '2026-01-01T00:00:00.000Z'
		});
	}, 15_000);

	it('keys image processing jobs by item and schedules pending image cleanup', async () => {
		const connection = await createDatabase({ driver: 'pglite' });
		close = connection.close;
		const queueBoss = await startQueue({ pglite: connection.client, schema: 'pgboss_test' });
		boss = queueBoss;

		const schedule = await queueBoss.getSchedule(JOB_NAMES.imageCleanupPending);
		expect(schedule?.cron).toBe(PENDING_IMAGE_CLEANUP_CRON);

		const jobId = await enqueueImageProcess(queueBoss, 'item-1', 'owner-1');
		const [job] = await queueBoss.findJobs<{ itemId: string; ownerId: string }>(
			JOB_NAMES.imageProcess,
			{ id: jobId }
		);
		expect(job).toMatchObject({
			singletonKey: 'item-1',
			data: { itemId: 'item-1', ownerId: 'owner-1' }
		});
	}, 15_000);
});
