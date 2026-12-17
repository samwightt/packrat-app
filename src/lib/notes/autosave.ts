import type { NotePayload } from './types.ts';

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export interface AutosaveState {
	noteId: string | null;
	title: string;
	body: string;
	createdAt: string | null;
	updatedAt: string | null;
	status: AutosaveStatus;
	conflict: NotePayload | null;
}

export type AutosaveRequest =
	| { kind: 'create'; title: string; body: string }
	| {
			kind: 'update';
			id: string;
			title: string;
			body: string;
			expectedUpdatedAt: string;
	  };

export type AutosaveResult =
	| { status: 'saved'; note: NotePayload }
	| { status: 'conflict'; current: NotePayload }
	| { status: 'error'; retryable?: boolean };

export interface AutosaveTimers {
	setTimeout(callback: () => void, delayMs: number): unknown;
	clearTimeout(handle: unknown): void;
}

export interface AutosaveOptions {
	initial?: NotePayload | null;
	save: (request: AutosaveRequest) => Promise<AutosaveResult>;
	onCreated?: (note: NotePayload) => void;
	debounceMs?: number;
	retryMs?: number;
	maxRetryMs?: number;
	timers?: AutosaveTimers;
}

const defaultTimers: AutosaveTimers = {
	setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
	clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>)
};

export function createAutosave(options: AutosaveOptions) {
	const debounceMs = options.debounceMs ?? 1000;
	const retryMs = options.retryMs ?? 2000;
	const maxRetryMs = options.maxRetryMs ?? 10000;
	const timers = options.timers ?? defaultTimers;

	const initial = options.initial ?? null;
	const state: AutosaveState = {
		noteId: initial?.id ?? null,
		title: initial?.title ?? '',
		body: initial?.bodyText ?? '',
		createdAt: initial?.createdAt ?? null,
		updatedAt: initial?.updatedAt ?? null,
		status: initial ? 'saved' : 'idle',
		conflict: null
	};

	let savedTitle = state.title;
	let savedBody = state.body;
	let debounceTimer: unknown = null;
	let retryTimer: unknown = null;
	let retryDelay = retryMs;
	let flushing: Promise<void> | null = null;
	let disposed = false;
	const listeners = new Set<(state: AutosaveState) => void>();

	function snapshot(): AutosaveState {
		return {
			...state,
			conflict: state.conflict ? { ...state.conflict } : null
		};
	}

	function emit() {
		if (listeners.size === 0) return;
		const next = snapshot();
		for (const listener of listeners) listener(next);
	}

	function clearTimer(handle: unknown): unknown {
		if (handle !== null) timers.clearTimeout(handle);
		return null;
	}

	function clearTimers() {
		debounceTimer = clearTimer(debounceTimer);
		retryTimer = clearTimer(retryTimer);
	}

	function isDirty() {
		return state.title !== savedTitle || state.body !== savedBody;
	}

	function isEmptyNewDraft() {
		return state.noteId === null && state.title.trim() === '' && state.body.trim() === '';
	}

	function scheduleDebounce() {
		debounceTimer = clearTimer(debounceTimer);
		debounceTimer = timers.setTimeout(() => {
			debounceTimer = null;
			void flush();
		}, debounceMs);
	}

	function scheduleRetry() {
		retryTimer = clearTimer(retryTimer);
		const delay = retryDelay;
		retryDelay = Math.min(retryDelay * 2, maxRetryMs);
		retryTimer = timers.setTimeout(() => {
			retryTimer = null;
			void flush();
		}, delay);
	}

	function afterDraftChange() {
		if (state.noteId === null && isEmptyNewDraft()) {
			clearTimers();
			retryDelay = retryMs;
			if (state.status !== 'idle') {
				state.status = 'idle';
				emit();
			}
			return;
		}

		if (!isDirty()) {
			clearTimers();
			retryDelay = retryMs;
			const nextStatus = state.noteId === null ? 'idle' : 'saved';
			if (state.status !== nextStatus) {
				state.status = nextStatus;
				emit();
			}
			return;
		}

		clearTimers();
		retryDelay = retryMs;
		state.status = 'saving';
		scheduleDebounce();
		emit();
	}

	async function drain() {
		while (!disposed) {
			if (state.status === 'conflict') return;
			if (!isDirty()) {
				if (state.status === 'saving') {
					state.status = state.noteId === null ? 'idle' : 'saved';
					emit();
				}
				return;
			}
			if (isEmptyNewDraft()) {
				clearTimers();
				if (state.status !== 'idle') {
					state.status = 'idle';
					emit();
				}
				return;
			}

			const draft = { title: state.title, body: state.body };
			const request: AutosaveRequest =
				state.noteId === null
					? { kind: 'create', ...draft }
					: {
							kind: 'update',
							id: state.noteId,
							...draft,
							expectedUpdatedAt: state.updatedAt!
						};

			clearTimers();
			if (state.status !== 'saving') {
				state.status = 'saving';
				emit();
			}

			let result: AutosaveResult;
			try {
				result = await options.save(request);
			} catch {
				result = { status: 'error', retryable: true };
			}
			if (disposed) return;

			if (result.status === 'saved') {
				const created = state.noteId === null;
				state.noteId = result.note.id;
				state.createdAt = result.note.createdAt ?? state.createdAt;
				state.updatedAt = result.note.updatedAt;
				state.conflict = null;
				savedTitle = draft.title;
				savedBody = draft.body;
				retryDelay = retryMs;

				if (created) options.onCreated?.(result.note);

				if (isDirty()) {
					state.status = 'saving';
					emit();
					continue;
				}

				state.status = 'saved';
				emit();
				return;
			}

			if (result.status === 'conflict') {
				state.status = 'conflict';
				state.conflict = result.current;
				emit();
				return;
			}

			state.status = 'error';
			if (result.retryable === false) {
				retryTimer = clearTimer(retryTimer);
			} else {
				scheduleRetry();
			}
			emit();
			return;
		}
	}

	function flush(): Promise<void> {
		if (state.status === 'conflict') return Promise.resolve();
		if (flushing) return flushing;
		clearTimers();
		if (!isDirty() && state.noteId !== null) return Promise.resolve();
		if (!isDirty() && state.noteId === null) return Promise.resolve();
		flushing = drain().finally(() => {
			flushing = null;
		});
		return flushing;
	}

	function setTitle(title: string) {
		if (state.status === 'conflict') return;
		if (state.title === title) return;
		state.title = title;
		afterDraftChange();
	}

	function setBody(body: string) {
		if (state.status === 'conflict') return;
		if (state.body === body) return;
		state.body = body;
		afterDraftChange();
	}

	function retry() {
		if (state.status !== 'error') return;
		clearTimers();
		retryDelay = retryMs;
		state.status = 'saving';
		emit();
		void flush();
	}

	function reload(note: NotePayload) {
		clearTimers();
		state.noteId = note.id;
		state.title = note.title ?? '';
		state.body = note.bodyText;
		state.createdAt = note.createdAt;
		state.updatedAt = note.updatedAt;
		state.status = 'saved';
		state.conflict = null;
		savedTitle = state.title;
		savedBody = state.body;
		retryDelay = retryMs;
		emit();
	}

	function acceptConflict() {
		if (state.conflict) reload(state.conflict);
	}

	function hasUnsavedWork() {
		if (state.status === 'conflict') return true;
		if (state.status === 'error') return true;
		if (state.status === 'saving') return true;
		if (isDirty() && !isEmptyNewDraft()) return true;
		return false;
	}

	function subscribe(listener: (state: AutosaveState) => void) {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}

	function dispose() {
		disposed = true;
		clearTimers();
		listeners.clear();
	}

	return {
		getState: snapshot,
		subscribe,
		setTitle,
		setBody,
		flush,
		retry,
		reload,
		acceptConflict,
		hasUnsavedWork,
		dispose
	};
}
