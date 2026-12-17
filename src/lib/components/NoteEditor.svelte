<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { beforeNavigate, goto, onNavigate } from '$app/navigation';
	import { createAutosave, type AutosaveState } from '#lib/notes/autosave.ts';
	import { fetchNote, saveNote } from '#lib/notes/client.ts';
	import type { NotePayload } from '#lib/notes/types.ts';

	let { initial = null }: { initial?: NotePayload | null } = $props();

	const initialNote = untrack(() => initial);
	const autosave = createAutosave({
		initial: initialNote,
		save: (request) => saveNote(request),
		onCreated: (note) => {
			void goto(`/items/${encodeURIComponent(note.id)}`, { replaceState: true });
		}
	});

	let viewState = $state<AutosaveState>(autosave.getState());
	const unsubscribe = autosave.subscribe((next) => {
		viewState = next;
	});

	let editorElement: HTMLElement | undefined = $state();
	let bodyElement: HTMLTextAreaElement | undefined = $state();
	let reloading = $state(false);

	function handleFieldBlur(event: FocusEvent) {
		const next = event.relatedTarget;
		// Moving between the title and body is not leaving the editor; the debounce keeps going.
		if (next instanceof Node && editorElement?.contains(next)) return;
		void autosave.flush();
	}

	beforeNavigate((navigation) => {
		if (navigation.willUnload) return;
		void autosave.flush();
	});

	onNavigate(async () => {
		await autosave.flush();
	});

	onMount(() => {
		const warnBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!autosave.hasUnsavedWork()) return;
			event.preventDefault();
			event.returnValue = '';
		};

		window.addEventListener('beforeunload', warnBeforeUnload);
		return () => window.removeEventListener('beforeunload', warnBeforeUnload);
	});

	onDestroy(() => {
		unsubscribe();
		autosave.dispose();
	});

	$effect(() => {
		const element = bodyElement;
		if (!element) return;
		// Reading the body keeps the textarea sized to its content as the user types.
		void viewState.body;
		element.style.height = 'auto';
		element.style.height = `${element.scrollHeight}px`;
	});

	const timestampFormatter = new Intl.DateTimeFormat('en-US', {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: 'UTC'
	});

	function formatTimestamp(value: string): string {
		const date = new Date(value);
		if (Number.isNaN(date.getTime())) return value;
		return `${timestampFormatter.format(date)} UTC`;
	}

	async function reloadConflict() {
		if (reloading || !viewState.noteId) return;
		reloading = true;
		try {
			const latest = await fetchNote(viewState.noteId);
			if (latest) {
				autosave.reload(latest);
			} else {
				autosave.acceptConflict();
			}
		} finally {
			reloading = false;
		}
	}
</script>

<article class="note-editor" aria-label="Note editor" bind:this={editorElement}>
	<div class="note-top">
		<p class="eyebrow">Note</p>
		{#if viewState.status !== 'conflict'}
			<p class="save-status" data-status={viewState.status} role="status" aria-live="polite">
				{#if viewState.status === 'saving'}
					Saving…
				{:else if viewState.status === 'saved'}
					Saved ✓
				{:else if viewState.status === 'error'}
					<button class="retry" type="button" onclick={() => autosave.retry()}>
						Couldn't save, retry
					</button>
				{/if}
			</p>
		{/if}
	</div>

	{#if viewState.status === 'conflict'}
		<div class="conflict" role="alert">
			<div>
				<strong>This note changed elsewhere</strong>
				<p>Reload to get the latest version. The edits on this page have not been saved.</p>
			</div>
			<button class="reload" type="button" disabled={reloading} onclick={reloadConflict}>
				{reloading ? 'Reloading…' : 'Reload'}
			</button>
		</div>
	{/if}

	<input
		class="title"
		type="text"
		aria-label="Title"
		placeholder="Untitled"
		autocomplete="off"
		readonly={viewState.status === 'conflict'}
		value={viewState.title}
		oninput={(event) => autosave.setTitle(event.currentTarget.value)}
		onblur={handleFieldBlur}
	/>

	<textarea
		class="body"
		bind:this={bodyElement}
		aria-label="Note body"
		placeholder="Write something worth keeping…"
		readonly={viewState.status === 'conflict'}
		value={viewState.body}
		oninput={(event) => autosave.setBody(event.currentTarget.value)}
		onblur={handleFieldBlur}></textarea>

	{#if viewState.createdAt && viewState.updatedAt}
		<p class="timestamps">
			<span>
				Created <time datetime={viewState.createdAt}>{formatTimestamp(viewState.createdAt)}</time>
			</span>
			<span>
				Updated <time datetime={viewState.updatedAt}>{formatTimestamp(viewState.updatedAt)}</time>
			</span>
		</p>
	{/if}
</article>

<style>
	.note-editor {
		display: grid;
		gap: 1.3rem;
		width: min(100%, 56rem);
		margin: 0 auto;
		padding: clamp(1.5rem, 4vw, 3rem);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: rgba(255, 250, 240, 0.72);
		box-shadow: 0 18px 50px rgba(67, 48, 25, 0.08);
	}

	.note-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		min-height: 1.5rem;
	}

	.eyebrow {
		margin: 0;
		color: var(--russet-dark);
		font-size: 0.72rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	.save-status {
		margin: 0;
		color: var(--ink-soft);
		font-size: 0.8rem;
		font-weight: 650;
		text-align: right;
	}

	.save-status[data-status='saved'] {
		color: var(--pine);
	}

	.save-status[data-status='error'] {
		color: var(--russet-dark);
	}

	.retry {
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.conflict {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.9rem 1.1rem;
		border: 1px solid rgba(182, 61, 31, 0.3);
		border-radius: var(--radius-md);
		background: rgba(212, 85, 51, 0.09);
		color: #8e2f17;
	}

	.conflict strong {
		font-size: 0.92rem;
	}

	.conflict p {
		margin: 0.25rem 0 0;
		font-size: 0.8rem;
		line-height: 1.45;
	}

	.reload {
		flex: 0 0 auto;
		padding: 0.55rem 0.95rem;
		border: 0;
		border-radius: 999px;
		background: var(--russet);
		color: var(--cream);
		font-size: 0.82rem;
		font-weight: 700;
	}

	.reload:hover:not(:disabled) {
		background: var(--russet-dark);
	}

	.reload:disabled {
		opacity: 0.65;
	}

	.title {
		width: 100%;
		padding: 0 0 0.4rem;
		border: 0;
		border-bottom: 1px solid transparent;
		background: transparent;
		color: var(--ink);
		font-family: var(--font-display);
		font-size: clamp(2.1rem, 4.5vw, 3.3rem);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.05;
	}

	.title::placeholder {
		color: rgba(29, 36, 31, 0.3);
	}

	.title:focus-visible {
		border-bottom-color: rgba(212, 85, 51, 0.45);
		outline: none;
	}

	.body {
		width: 100%;
		min-height: 18rem;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--ink);
		font-family: var(--font-body);
		font-size: 1.04rem;
		line-height: 1.75;
		overflow: hidden;
		resize: none;
	}

	.body::placeholder {
		color: rgba(29, 36, 31, 0.38);
	}

	.body:focus-visible {
		outline: 3px solid rgba(212, 85, 51, 0.45);
		outline-offset: 6px;
		border-radius: 0.5rem;
	}

	.title[readonly],
	.body[readonly] {
		opacity: 0.82;
	}

	.timestamps {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 1.25rem;
		margin: 0;
		padding-top: 1rem;
		border-top: 1px solid var(--line);
		color: var(--ink-soft);
		font-size: 0.78rem;
	}

	@media (max-width: 640px) {
		.conflict {
			align-items: flex-start;
			flex-direction: column;
		}

		.body {
			min-height: 14rem;
		}
	}
</style>
