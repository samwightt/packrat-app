import { timingSafeEqual } from 'node:crypto';
import { json } from '@sveltejs/kit';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import * as v from 'valibot';
import { s3EventNotificationSchema, type S3EventNotification } from '../validation/storage';
import type { Database } from './db/factory';
import { images, items } from './db/schema';

const IMAGE_ORIGINAL_KEY = /^users\/([^/]+)\/images\/([^/]+)\/original$/;

export interface StorageEventKey {
	ownerId: string;
	itemId: string;
	key: string;
}

export type EnqueueImageProcess = (itemId: string, ownerId: string) => Promise<string>;

export interface StorageEventDependencies {
	db: Database;
	enqueueImageProcess: EnqueueImageProcess;
}

export interface StorageEventHandlerOptions extends StorageEventDependencies {
	token: string;
}

export function parseImageOriginalKey(rawKey: string): StorageEventKey | null {
	let key: string;
	try {
		key = decodeURIComponent(rawKey);
	} catch {
		return null;
	}

	const match = IMAGE_ORIGINAL_KEY.exec(key);
	if (!match) return null;

	return { ownerId: match[1]!, itemId: match[2]!, key };
}

function isAuthorized(header: string | null, token: string): boolean {
	if (!header || !token) return false;
	const match = /^Bearer\s+(.+)$/i.exec(header.trim());
	if (!match) return false;

	const provided = Buffer.from(match[1]!, 'utf8');
	const expected = Buffer.from(token, 'utf8');
	return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function claimPendingImage(
	db: Database,
	{ itemId, ownerId, key }: StorageEventKey
): Promise<string | null> {
	// The conditional update is the idempotency boundary: only the first event for a
	// pending image flips it to processing and may enqueue work.
	const [claimed] = await db
		.update(images)
		.set({ status: 'processing' })
		.where(
			and(
				eq(images.itemId, itemId),
				eq(images.originalKey, key),
				eq(images.status, 'pending'),
				inArray(
					images.itemId,
					db
						.select({ id: items.id })
						.from(items)
						.where(and(eq(items.ownerId, ownerId), isNull(items.deletedAt)))
				)
			)
		)
		.returning({ itemId: images.itemId });

	return claimed?.itemId ?? null;
}

export async function handleStorageEventNotification(
	payload: S3EventNotification,
	{ db, enqueueImageProcess }: StorageEventDependencies
): Promise<{ enqueued: number }> {
	let enqueued = 0;

	for (const record of payload.Records) {
		if (!record.eventName.startsWith('s3:ObjectCreated:')) continue;

		const parsed = parseImageOriginalKey(record.s3.object.key);
		if (!parsed) continue;

		const claimed = await claimPendingImage(db, parsed);
		if (!claimed) continue;

		try {
			await enqueueImageProcess(parsed.itemId, parsed.ownerId);
			enqueued++;
		} catch (error) {
			// Let a redelivery retry the enqueue instead of leaving the image stuck in processing.
			await db
				.update(images)
				.set({ status: 'pending' })
				.where(and(eq(images.itemId, parsed.itemId), eq(images.status, 'processing')));
			throw error;
		}
	}

	return { enqueued };
}

export function createStorageEventHandler({
	db,
	enqueueImageProcess,
	token
}: StorageEventHandlerOptions): (request: Request) => Promise<Response> {
	return async (request) => {
		if (!isAuthorized(request.headers.get('authorization'), token)) {
			return json({ message: 'A valid storage webhook token is required.' }, { status: 401 });
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return json({ message: 'Send the storage event as JSON.' }, { status: 400 });
		}

		const parsed = v.safeParse(s3EventNotificationSchema, body);
		if (!parsed.success) {
			return json(
				{ message: parsed.issues[0]?.message ?? 'Check the storage event payload.' },
				{ status: 400 }
			);
		}

		const result = await handleStorageEventNotification(parsed.output, {
			db,
			enqueueImageProcess
		});
		return json(result);
	};
}
