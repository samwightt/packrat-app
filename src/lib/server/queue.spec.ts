import { PGlite } from '@electric-sql/pglite';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { PgBoss } from 'pg-boss';
import { enqueueSystemCheck, QUEUE_NAMES, registerWorkers, startQueue } from './queue';

let client: PGlite | undefined;
let boss: PgBoss | undefined;

afterEach(async () => {
	await boss?.stop({ graceful: true, close: true });
	await client?.close();
	boss = undefined;
	client = undefined;
});

describe('pg-boss queue foundation', () => {
	it('enqueues and processes the queue smoke job on PGlite', async () => {
		client = new PGlite();
		await client.waitReady;
		const queueBoss = await startQueue({ pglite: client, schema: 'pgboss_test' });
		boss = queueBoss;
		await registerWorkers(queueBoss);

		const queue = QUEUE_NAMES.systemCheck;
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
