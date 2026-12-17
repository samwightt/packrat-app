import type { AutosaveRequest, AutosaveResult } from './autosave.ts';
import type { NotePayload } from './types.ts';

type Fetch = typeof fetch;

function retryableStatus(status: number): boolean {
	return status >= 500 || status === 408 || status === 429;
}

async function readNote(response: Response): Promise<NotePayload | null> {
	try {
		const body = (await response.json()) as { note?: NotePayload };
		return body.note ?? null;
	} catch {
		return null;
	}
}

async function readCurrent(response: Response): Promise<NotePayload | null> {
	try {
		const body = (await response.json()) as { current?: NotePayload };
		return body.current ?? null;
	} catch {
		return null;
	}
}

export async function saveNote(
	request: AutosaveRequest,
	fetchImpl: Fetch = fetch
): Promise<AutosaveResult> {
	try {
		const isCreate = request.kind === 'create';
		const response = await fetchImpl(
			isCreate ? '/api/notes' : `/api/notes/${encodeURIComponent(request.id)}`,
			{
				method: isCreate ? 'POST' : 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(
					isCreate
						? { title: request.title, body: request.body }
						: {
								title: request.title,
								body: request.body,
								expectedUpdatedAt: request.expectedUpdatedAt
							}
				)
			}
		);

		if (response.status === 409) {
			const current = await readCurrent(response);
			if (current) return { status: 'conflict', current };
			return { status: 'error', retryable: false };
		}

		if (response.ok) {
			const note = await readNote(response);
			if (note) return { status: 'saved', note };
			return { status: 'error', retryable: false };
		}

		return { status: 'error', retryable: retryableStatus(response.status) };
	} catch {
		return { status: 'error', retryable: true };
	}
}

export async function fetchNote(id: string, fetchImpl: Fetch = fetch): Promise<NotePayload | null> {
	try {
		const response = await fetchImpl(`/api/notes/${encodeURIComponent(id)}`);
		if (!response.ok) return null;
		return await readNote(response);
	} catch {
		return null;
	}
}
