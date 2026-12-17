import * as v from 'valibot';
import { imageUploadSchema } from '#lib/validation/images.ts';

export type UploadStatus = 'waiting' | 'creating' | 'uploading' | 'uploaded' | 'error';

export interface UploadEntry {
	key: string;
	uploadKey: string;
	filename: string;
	contentType: string;
	byteSize: number;
	status: UploadStatus;
	progress: number;
	error: string | null;
	retryable: boolean;
	itemId: string | null;
}

export interface UploadCreatedItem {
	id: string;
	kind: 'image' | 'note';
	title: string | null;
	description: string | null;
	createdAt: string;
}

interface UploadTarget {
	url: string;
	contentType: string;
	expiresInSeconds: number;
}

interface CreatedUpload {
	item: UploadCreatedItem;
	upload: UploadTarget;
}

export interface ImageUploadQueueOptions {
	/** Called once the server has created the pending item, before the file bytes are sent. */
	onCreated?: (item: UploadCreatedItem) => void;
	/** Called after a failed upload's pending item has been discarded server-side. */
	onDiscarded?: (itemId: string) => void;
	maxConcurrent?: number;
	endpoint?: string;
}

class UploadError extends Error {
	readonly retryable: boolean;

	constructor(message: string, retryable: boolean) {
		super(message);
		this.retryable = retryable;
	}
}

export function createImageUploadQueue(options: ImageUploadQueueOptions = {}) {
	const endpoint = options.endpoint ?? '/api/images';
	const maxConcurrent = options.maxConcurrent ?? 2;

	let entries = $state<UploadEntry[]>([]);
	let nextKey = 0;

	// File bodies stay out of reactive state; the queue only tracks their metadata.
	const files = new Map<string, File>();
	const waiting: string[] = [];
	let activeUploads = 0;

	function findEntry(key: string): UploadEntry | undefined {
		return entries.find((entry) => entry.key === key);
	}

	function addFiles(selected: File[]) {
		for (const file of selected) {
			const key = `upload-${nextKey++}`;
			const uploadKey = crypto.randomUUID();
			const contentType = file.type.trim().toLowerCase();
			const parsed = v.safeParse(imageUploadSchema, {
				filename: file.name,
				contentType,
				byteSize: file.size
			});

			if (!parsed.success) {
				entries.push({
					key,
					uploadKey,
					filename: file.name,
					contentType,
					byteSize: file.size,
					status: 'error',
					progress: 0,
					error: parsed.issues[0]?.message ?? 'That file cannot be uploaded.',
					retryable: false,
					itemId: null
				});
				continue;
			}

			files.set(key, file);
			entries.push({
				key,
				uploadKey,
				filename: parsed.output.filename,
				contentType: parsed.output.contentType,
				byteSize: parsed.output.byteSize,
				status: 'waiting',
				progress: 0,
				error: null,
				retryable: false,
				itemId: null
			});
			waiting.push(key);
		}

		pump();
	}

	function pump() {
		while (activeUploads < maxConcurrent && waiting.length > 0) {
			const key = waiting.shift()!;
			activeUploads += 1;
			void run(key).finally(() => {
				activeUploads -= 1;
				pump();
			});
		}
	}

	async function run(key: string) {
		const entry = findEntry(key);
		const file = files.get(key);
		if (!entry || !file) return;

		entry.error = null;
		entry.progress = 0;

		// A fresh link means a 403 is likely a real mismatch rather than an expired signature.
		const usesRefreshedLink = entry.itemId !== null;

		try {
			entry.status = 'creating';
			const target = usesRefreshedLink
				? await refreshUpload(entry.itemId!)
				: (await createUpload(entry)).upload;

			entry.status = 'uploading';
			await putFile(
				target.url,
				target.contentType,
				file,
				(percent) => {
					entry.progress = percent;
				},
				!usesRefreshedLink
			);

			entry.progress = 100;
			entry.status = 'uploaded';
			entry.retryable = false;
		} catch (error) {
			entry.status = 'error';
			if (error instanceof UploadError) {
				entry.error = error.message;
				entry.retryable = error.retryable;
			} else {
				entry.error = 'The upload did not finish. Check your connection and try again.';
				entry.retryable = true;
			}
		}
	}

	async function createUpload(entry: UploadEntry): Promise<CreatedUpload> {
		const response = await fetch(endpoint, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				filename: entry.filename,
				contentType: entry.contentType,
				byteSize: entry.byteSize,
				uploadKey: entry.uploadKey
			})
		});

		if (!response.ok) {
			throw new UploadError(
				await errorMessage(response, 'Could not start the upload.'),
				retryableStatus(response.status)
			);
		}

		const created = (await response.json()) as CreatedUpload;
		entry.itemId = created.item.id;
		options.onCreated?.(created.item);
		return created;
	}

	async function refreshUpload(itemId: string): Promise<UploadTarget> {
		const response = await fetch(`${endpoint}/${encodeURIComponent(itemId)}/upload-url`, {
			method: 'POST'
		});

		if (!response.ok) {
			throw new UploadError(
				await errorMessage(response, 'Could not prepare the upload again.'),
				retryableStatus(response.status)
			);
		}

		return (await response.json()) as UploadTarget;
	}

	function retry(key: string) {
		const entry = findEntry(key);
		if (!entry || entry.status !== 'error' || !entry.retryable) return;

		entry.status = 'waiting';
		waiting.push(key);
		pump();
	}

	async function dismiss(key: string) {
		const entry = findEntry(key);
		if (!entry) return;

		entries = entries.filter((candidate) => candidate.key !== key);
		files.delete(key);

		// A failed upload that already created rows would otherwise leave a pending card that
		// can never finish. Uploaded entries belong in the library, so only errors are discarded.
		if (entry.status === 'error' && entry.itemId) {
			const itemId = entry.itemId;
			try {
				const response = await fetch(`${endpoint}/${encodeURIComponent(itemId)}`, {
					method: 'DELETE'
				});
				if (response.ok || response.status === 404) options.onDiscarded?.(itemId);
			} catch {
				// Discarding is best effort; the upload row is already gone from the queue.
			}
		}
	}

	return {
		get entries() {
			return entries;
		},
		addFiles,
		retry,
		dismiss
	};
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
	try {
		const body = (await response.json()) as { message?: unknown };
		if (typeof body.message === 'string' && body.message) return body.message;
	} catch {
		// Not a JSON error body; fall through to the generic message.
	}
	return fallback;
}

function retryableStatus(status: number): boolean {
	return status >= 500 || status === 408 || status === 429;
}

export function uploadProgressPercent(event: {
	lengthComputable: boolean;
	loaded: number;
	total: number;
}): number | null {
	if (!event.lengthComputable || event.total <= 0) return null;
	return Math.min(99, Math.round((event.loaded / event.total) * 100));
}

function putFile(
	url: string,
	contentType: string,
	file: File,
	onProgress: (percent: number) => void,
	retryOnForbidden: boolean
): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open('PUT', url);
		request.setRequestHeader('Content-Type', contentType);
		request.upload.addEventListener('progress', (event) => {
			const percent = uploadProgressPercent(event);
			if (percent !== null) onProgress(percent);
		});
		request.addEventListener('load', () => {
			if (request.status >= 200 && request.status < 300) {
				resolve();
				return;
			}
			if (request.status === 403) {
				reject(
					new UploadError(
						retryOnForbidden
							? 'Storage rejected the upload link. Try again to refresh it.'
							: 'Storage rejected the file. Check its type and size, then add it again.',
						retryOnForbidden
					)
				);
				return;
			}
			const retryable = retryableStatus(request.status);
			reject(
				new UploadError(
					retryable
						? `Storage answered with ${request.status}. Try again in a moment.`
						: `Storage answered with ${request.status}. The file was not saved.`,
					retryable
				)
			);
		});
		request.addEventListener('error', () => {
			reject(
				new UploadError('Could not reach storage. Check your connection and try again.', true)
			);
		});
		request.addEventListener('abort', () => {
			reject(new UploadError('The upload was cancelled.', true));
		});
		request.send(file);
	});
}
