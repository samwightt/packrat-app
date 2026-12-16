import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { PgBoss } from 'pg-boss';
import { createDatabase } from './db/factory';
import { enqueueSystemCheck, JOB_NAMES, registerWorkers, startQueue } from './queue';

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
		await registerWorkers(queueBoss);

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
});
