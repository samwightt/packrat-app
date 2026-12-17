import { STORAGE_WEBHOOK_TOKEN } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { enqueueImageProcessJob } from '#lib/server/queue-runtime.ts';
import { createStorageEventHandler } from '#lib/server/storage-events.ts';
import type { RequestHandler } from './$types';

const handleStorageEvent = createStorageEventHandler({
	db,
	enqueueImageProcess: enqueueImageProcessJob,
	token: STORAGE_WEBHOOK_TOKEN
});

export const POST: RequestHandler = ({ request }) => handleStorageEvent(request);
