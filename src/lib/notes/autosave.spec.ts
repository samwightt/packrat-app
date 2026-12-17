import { describe, expect, it, vi } from 'vite-plus/test';
import {
	createAutosave,
	type AutosaveRequest,
	type AutosaveResult,
	type AutosaveTimers
} from './autosave.ts';
import type { NotePayload } from './types.ts';

const baseNote: NotePayload = {
	id: 'note-1',
	title: 'Groceries',
	bodyText: 'Milk and eggs',
	createdAt: '2026-01-01T10:00:00.000Z',
	updatedAt: '2026-01-02T10:00:00.000Z'
};

class ManualTimers implements AutosaveTimers {
	private entries = new Map<number, { at: number; callback: () => void }>();
	private nextId = 1;
	now = 0;

	setTimeout(callback: () => void, delayMs: number) {
		const id = this.nextId++;
		this.entries.set(id, { at: this.now + delayMs, callback });
		return id;
	}

	clearTimeout(handle: unknown) {
		this.entries.delete(handle as number);
	}

	pending(): number[] {
		return [...this.entries.values()].map((entry) => entry.at - this.now).sort((a, b) => a - b);
	}

	async advance(ms: number) {
		const target = this.now + ms;
		while (true) {
			const due = [...this.entries.entries()]
				.filter(([, entry]) => entry.at <= target)
				.sort((a, b) => a[1].at - b[1].at)[0];
			if (!due) break;
			const [id, entry] = due;
			this.entries.delete(id);
			this.now = entry.at;
			entry.callback();
			await settle();
		}
		this.now = target;
	}
}

async function settle() {
	for (let index = 0; index < 12; index += 1) await Promise.resolve();
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function setup(
	results: Array<AutosaveResult | Error | Promise<AutosaveResult>>,
	options: { initial?: NotePayload | null; onCreated?: (note: NotePayload) => void } = {}
) {
	const timers = new ManualTimers();
	const calls: AutosaveRequest[] = [];
	const save = vi.fn(async (request: AutosaveRequest): Promise<AutosaveResult> => {
		calls.push(request);
		const next = results.shift();
		if (next instanceof Error) throw next;
		if (next === undefined) throw new Error('No scripted result left');
		return next;
	});
	const onCreated = options.onCreated ?? vi.fn();
	const autosave = createAutosave({
		initial: options.initial,
		save,
		onCreated,
		timers,
		debounceMs: 1000,
		retryMs: 2000,
		maxRetryMs: 8000
	});
	return { autosave, timers, save, calls, onCreated };
}

function saved(overrides: Partial<NotePayload> = {}): AutosaveResult {
	return { status: 'saved', note: { ...baseNote, ...overrides } };
}

describe('createAutosave', () => {
	it('starts idle for a new note and saved for an existing note', () => {
		const fresh = setup([]);
		expect(fresh.autosave.getState()).toMatchObject({
			noteId: null,
			title: '',
			body: '',
			createdAt: null,
			updatedAt: null,
			status: 'idle',
			conflict: null
		});

		const existing = setup([], { initial: baseNote });
		expect(existing.autosave.getState()).toMatchObject({
			noteId: 'note-1',
			title: 'Groceries',
			body: 'Milk and eggs',
			createdAt: baseNote.createdAt,
			updatedAt: baseNote.updatedAt,
			status: 'saved'
		});
	});

	it('debounces saves for one second after typing stops', async () => {
		const { autosave, timers, save } = setup([saved({ title: 'Groceries', bodyText: '' })]);

		autosave.setTitle('Groceries');
		expect(autosave.getState().status).toBe('saving');
		expect(timers.pending()).toEqual([1000]);

		await timers.advance(999);
		expect(save).not.toHaveBeenCalled();

		await timers.advance(1);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith({ kind: 'create', title: 'Groceries', body: '' });
		expect(autosave.getState()).toMatchObject({
			noteId: 'note-1',
			status: 'saved',
			updatedAt: baseNote.updatedAt
		});
	});

	it('restarts the debounce timer when typing continues', async () => {
		const { autosave, timers, save } = setup([saved({ bodyText: 'ab' })]);

		autosave.setBody('a');
		await timers.advance(600);
		autosave.setBody('ab');
		expect(timers.pending()).toEqual([1000]);

		await timers.advance(600);
		expect(save).not.toHaveBeenCalled();

		await timers.advance(400);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith({ kind: 'create', title: '', body: 'ab' });
	});

	it('flushes immediately and cancels the pending debounce', async () => {
		const { autosave, timers, save } = setup([saved({ bodyText: 'typed' })]);

		autosave.setBody('typed');
		await autosave.flush();

		expect(save).toHaveBeenCalledExactlyOnceWith({ kind: 'create', title: '', body: 'typed' });
		expect(timers.pending()).toEqual([]);
		expect(autosave.getState().status).toBe('saved');
	});

	it('does not create anything for an abandoned empty new note', async () => {
		const { autosave, timers, save } = setup([]);

		autosave.setTitle('   ');
		autosave.setBody(' \n ');
		await autosave.flush();
		await timers.advance(1000);

		expect(save).not.toHaveBeenCalled();
		expect(autosave.getState().status).toBe('idle');
		expect(autosave.hasUnsavedWork()).toBe(false);
	});

	it('returns to saved when a new note is cleared back to empty', async () => {
		const { autosave, timers, save } = setup([]);

		autosave.setTitle('Draft');
		autosave.setTitle('');
		await timers.advance(2000);

		expect(save).not.toHaveBeenCalled();
		expect(autosave.getState().status).toBe('idle');
		expect(timers.pending()).toEqual([]);
	});

	it('creates once and then updates the same note with expectedUpdatedAt', async () => {
		const updatedAt = '2026-01-02T11:00:00.000Z';
		const onCreated = vi.fn();
		const { autosave, timers, save } = setup(
			[
				saved({ title: 'First', bodyText: 'One' }),
				saved({ title: 'First', bodyText: 'Two', updatedAt }),
				saved({ title: 'Second', bodyText: 'Two', updatedAt: '2026-01-02T12:00:00.000Z' })
			],
			{ onCreated }
		);

		autosave.setTitle('First');
		autosave.setBody('One');
		await timers.advance(1000);
		expect(onCreated).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'note-1' }));

		autosave.setBody('Two');
		await timers.advance(1000);
		expect(save).toHaveBeenNthCalledWith(2, {
			kind: 'update',
			id: 'note-1',
			title: 'First',
			body: 'Two',
			expectedUpdatedAt: baseNote.updatedAt
		});

		autosave.setTitle('Second');
		await timers.advance(1000);
		expect(save).toHaveBeenNthCalledWith(3, {
			kind: 'update',
			id: 'note-1',
			title: 'Second',
			body: 'Two',
			expectedUpdatedAt: updatedAt
		});
		expect(onCreated).toHaveBeenCalledTimes(1);
	});

	it('saves edits made while a save is in flight', async () => {
		const first = deferred<AutosaveResult>();
		const second = deferred<AutosaveResult>();
		const timers = new ManualTimers();
		const calls: AutosaveRequest[] = [];
		const onCreated = vi.fn();
		const autosave = createAutosave({
			timers,
			onCreated,
			save: async (request) => {
				calls.push(request);
				return calls.length === 1 ? first.promise : second.promise;
			}
		});

		autosave.setTitle('First');
		const flushing = autosave.flush();
		expect(calls).toEqual([{ kind: 'create', title: 'First', body: '' }]);

		autosave.setBody('While saving');
		expect(autosave.getState().status).toBe('saving');

		first.resolve(saved({ title: 'First', bodyText: '' }));
		await settle();
		expect(calls[1]).toEqual({
			kind: 'update',
			id: 'note-1',
			title: 'First',
			body: 'While saving',
			expectedUpdatedAt: baseNote.updatedAt
		});

		second.resolve(
			saved({ title: 'First', bodyText: 'While saving', updatedAt: '2026-01-03T00:00:00.000Z' })
		);
		await flushing;
		expect(autosave.getState()).toMatchObject({
			title: 'First',
			body: 'While saving',
			updatedAt: '2026-01-03T00:00:00.000Z',
			status: 'saved'
		});
		expect(onCreated).toHaveBeenCalledTimes(1);
	});

	it('retries failed saves automatically with backoff and keeps the text', async () => {
		const { autosave, timers, save } = setup([
			{ status: 'error', retryable: true },
			{ status: 'error', retryable: true },
			saved({ bodyText: 'Keep me' })
		]);

		autosave.setBody('Keep me');
		await timers.advance(1000);
		expect(save).toHaveBeenCalledTimes(1);
		expect(autosave.getState()).toMatchObject({ status: 'error', body: 'Keep me' });
		expect(timers.pending()).toEqual([2000]);

		await timers.advance(2000);
		expect(save).toHaveBeenCalledTimes(2);
		expect(timers.pending()).toEqual([4000]);
		expect(autosave.getState()).toMatchObject({ status: 'error', body: 'Keep me' });

		await timers.advance(4000);
		expect(save).toHaveBeenCalledTimes(3);
		expect(autosave.getState()).toMatchObject({ status: 'saved', body: 'Keep me' });
		expect(timers.pending()).toEqual([]);
	});

	it('treats a rejected save as retryable and lets the user retry immediately', async () => {
		const { autosave, timers, save } = setup([
			new Error('offline'),
			saved({ bodyText: 'Still here' })
		]);

		autosave.setBody('Still here');
		await timers.advance(1000);
		expect(autosave.getState().status).toBe('error');
		expect(timers.pending()).toEqual([2000]);

		autosave.retry();
		await settle();
		expect(save).toHaveBeenCalledTimes(2);
		expect(autosave.getState()).toMatchObject({ status: 'saved', body: 'Still here' });
		expect(timers.pending()).toEqual([]);
	});

	it('does not auto-retry a request the server rejected outright', async () => {
		const { autosave, timers, save } = setup([
			{ status: 'error', retryable: false },
			saved({ bodyText: 'Fixed' })
		]);

		autosave.setBody('Fixed');
		await timers.advance(1000);
		expect(autosave.getState().status).toBe('error');
		expect(timers.pending()).toEqual([]);

		autosave.retry();
		await settle();
		expect(save).toHaveBeenCalledTimes(2);
		expect(autosave.getState().status).toBe('saved');
	});

	it('stops saving on conflict and only applies server content on reload', async () => {
		const current: NotePayload = {
			...baseNote,
			title: 'Other tab',
			bodyText: 'Written elsewhere',
			updatedAt: '2026-01-02T12:00:00.000Z'
		};
		const { autosave, timers, save } = setup(
			[{ status: 'conflict', current }, saved({ title: 'Other tab', bodyText: 'Reloaded' })],
			{ initial: baseNote }
		);

		autosave.setBody('Local draft');
		await timers.advance(1000);
		expect(save).toHaveBeenLastCalledWith({
			kind: 'update',
			id: 'note-1',
			title: 'Groceries',
			body: 'Local draft',
			expectedUpdatedAt: baseNote.updatedAt
		});
		expect(autosave.getState()).toMatchObject({
			status: 'conflict',
			body: 'Local draft',
			conflict: current
		});
		expect(autosave.hasUnsavedWork()).toBe(true);

		// Editing is ignored while the conflict is unresolved so the draft cannot be overwritten.
		autosave.setBody('Changed again');
		await autosave.flush();
		await timers.advance(5000);
		expect(autosave.getState().body).toBe('Local draft');
		expect(save).toHaveBeenCalledTimes(1);

		autosave.acceptConflict();
		expect(autosave.getState()).toMatchObject({
			status: 'saved',
			title: 'Other tab',
			body: 'Written elsewhere',
			updatedAt: '2026-01-02T12:00:00.000Z',
			conflict: null
		});
		expect(autosave.hasUnsavedWork()).toBe(false);

		autosave.setBody('Reloaded');
		await timers.advance(1000);
		expect(save).toHaveBeenLastCalledWith({
			kind: 'update',
			id: 'note-1',
			title: 'Other tab',
			body: 'Reloaded',
			expectedUpdatedAt: '2026-01-02T12:00:00.000Z'
		});
	});

	it('reports pending work for close warnings while typing, retrying, or conflicted', async () => {
		const current = { ...baseNote, bodyText: 'Elsewhere', updatedAt: '2026-01-04T00:00:00.000Z' };
		const { autosave, timers } = setup(
			[
				{ status: 'error', retryable: true },
				saved({ bodyText: 'Saved' }),
				{ status: 'conflict', current }
			],
			{ initial: baseNote }
		);

		expect(autosave.hasUnsavedWork()).toBe(false);
		autosave.setBody('Draft');
		expect(autosave.hasUnsavedWork()).toBe(true);

		await timers.advance(1000);
		expect(autosave.getState().status).toBe('error');
		expect(autosave.hasUnsavedWork()).toBe(true);

		autosave.retry();
		await settle();
		expect(autosave.getState().status).toBe('saved');
		expect(autosave.hasUnsavedWork()).toBe(false);

		autosave.setBody('Conflict draft');
		await timers.advance(1000);
		expect(autosave.getState().status).toBe('conflict');
		expect(autosave.hasUnsavedWork()).toBe(true);

		autosave.acceptConflict();
		expect(autosave.hasUnsavedWork()).toBe(false);
	});

	it('notifies subscribers whenever the state changes', () => {
		const { autosave } = setup([], { initial: baseNote });
		const states: string[] = [];
		const unsubscribe = autosave.subscribe((state) => states.push(state.status));

		autosave.setBody('Different');
		unsubscribe();
		autosave.setBody('Not observed');

		expect(states).toEqual(['saving']);
	});

	it('disposes timers and listeners when the editor goes away', async () => {
		const { autosave, timers, save } = setup([saved({ bodyText: 'x' })]);
		const listener = vi.fn();
		autosave.subscribe(listener);

		autosave.setBody('x');
		expect(listener).toHaveBeenCalledTimes(1);
		listener.mockClear();

		autosave.dispose();
		await timers.advance(2000);

		expect(save).not.toHaveBeenCalled();
		expect(timers.pending()).toEqual([]);
		expect(listener).not.toHaveBeenCalled();
	});
});
