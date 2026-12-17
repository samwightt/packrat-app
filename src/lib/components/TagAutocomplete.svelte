<script lang="ts">
	import type { TagSuggestion } from '#lib/tags.ts';

	interface Props {
		id: string;
		name: string;
		label: string;
		placeholder?: string;
		value?: string;
		excludedIds?: string[];
	}

	let {
		id,
		name,
		label,
		placeholder = 'Search your tags…',
		value = $bindable(''),
		excludedIds = []
	}: Props = $props();

	let suggestions = $state<TagSuggestion[]>([]);
	let open = $state(false);
	let activeIndex = $state(-1);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let requestId = 0;
	let debounceTimer: ReturnType<typeof setTimeout> | undefined;

	let listId = $derived(`${id}-suggestions`);

	async function search(query: string) {
		const request = ++requestId;
		const trimmed = query.trim();
		if (!trimmed) {
			suggestions = [];
			loading = false;
			error = null;
			return;
		}

		loading = true;
		error = null;
		try {
			const response = await fetch(`/api/tags/search?q=${encodeURIComponent(trimmed)}`);
			if (request !== requestId) return;

			if (!response.ok) {
				let message = 'Could not search your tags.';
				try {
					const body = (await response.json()) as { message?: unknown };
					if (typeof body.message === 'string' && body.message) message = body.message;
				} catch {
					// Not a JSON error body; use the fallback message.
				}
				throw new Error(message);
			}

			const body = (await response.json()) as { matches?: TagSuggestion[] };
			if (request !== requestId) return;

			const excluded = new Set(excludedIds);
			suggestions = (body.matches ?? []).filter((match) => !excluded.has(match.tag.id));
			activeIndex = -1;
			open = true;
		} catch (caught) {
			if (request !== requestId) return;
			suggestions = [];
			error =
				caught instanceof Error && caught.message ? caught.message : 'Could not search your tags.';
			open = true;
		} finally {
			if (request === requestId) loading = false;
		}
	}

	function scheduleSearch(query: string) {
		if (debounceTimer) clearTimeout(debounceTimer);
		const trimmed = query.trim();

		if (!trimmed) {
			requestId++;
			suggestions = [];
			loading = false;
			error = null;
			open = false;
			activeIndex = -1;
			return;
		}

		suggestions = [];
		activeIndex = -1;
		loading = true;
		error = null;
		open = true;
		debounceTimer = setTimeout(() => {
			void search(query);
		}, 120);
	}

	function handleInput(event: Event & { currentTarget: HTMLInputElement }) {
		value = event.currentTarget.value;
		scheduleSearch(value);
	}

	function choose(suggestion: TagSuggestion) {
		if (debounceTimer) clearTimeout(debounceTimer);
		requestId++;
		value = suggestion.tag.name;
		suggestions = [];
		open = false;
		activeIndex = -1;
		loading = false;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			if (!open && value.trim()) open = true;
			if (suggestions.length > 0) {
				event.preventDefault();
				activeIndex = activeIndex < suggestions.length - 1 ? activeIndex + 1 : 0;
			}
		} else if (event.key === 'ArrowUp') {
			if (suggestions.length > 0) {
				event.preventDefault();
				activeIndex = activeIndex > 0 ? activeIndex - 1 : suggestions.length - 1;
			}
		} else if (event.key === 'Enter') {
			if (open && activeIndex >= 0 && suggestions[activeIndex]) {
				event.preventDefault();
				choose(suggestions[activeIndex]);
			}
		} else if (event.key === 'Escape') {
			if (open) {
				event.preventDefault();
				open = false;
				activeIndex = -1;
			}
		}
	}

	function handleBlur() {
		open = false;
		activeIndex = -1;
	}

	let expanded = $derived(open && (loading || error !== null || suggestions.length > 0));
</script>

<div class="autocomplete">
	<label for={id}>{label}</label>
	<input
		{id}
		{name}
		type="text"
		role="combobox"
		aria-autocomplete="list"
		aria-expanded={expanded}
		aria-controls={listId}
		aria-activedescendant={activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
		autocomplete="off"
		{placeholder}
		{value}
		oninput={handleInput}
		onkeydown={handleKeydown}
		onblur={handleBlur}
	/>

	{#if expanded}
		<div class="suggestions-wrap">
			{#if error}
				<div class="suggestion-message" role="alert">
					<p>{error}</p>
					<button
						type="button"
						onmousedown={(event) => event.preventDefault()}
						onclick={() => void search(value)}
					>
						Try again
					</button>
				</div>
			{:else if loading && suggestions.length === 0}
				<p class="suggestion-message" aria-live="polite">Searching…</p>
			{:else}
				<ul id={listId} class="suggestions" role="listbox" aria-label="Tag suggestions">
					{#each suggestions as suggestion, index (suggestion.tag.id + suggestion.matchedName)}
						<li>
							<button
								type="button"
								id={`${id}-option-${index}`}
								role="option"
								aria-selected={index === activeIndex}
								class:active={index === activeIndex}
								onmousedown={(event) => event.preventDefault()}
								onclick={() => choose(suggestion)}
							>
								{#if suggestion.kind === 'alias'}
									<span class="alias-match">
										{suggestion.matchedName}
										<span aria-hidden="true">→</span>
										{suggestion.tag.name}
									</span>
									<span class="kind">alias</span>
								{:else}
									<span>{suggestion.tag.name}</span>
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.autocomplete {
		position: relative;
		display: grid;
		gap: 0.4rem;
	}

	label {
		color: var(--ink-soft);
		font-size: 0.78rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	input {
		width: 100%;
		min-height: 2.75rem;
		padding: 0 1rem;
		border: 1px solid var(--line);
		border-radius: 0.9rem;
		background: rgba(255, 250, 240, 0.85);
		color: var(--ink);
	}

	input:focus {
		border-color: var(--pine);
		background: var(--cream);
	}

	.suggestions-wrap {
		position: absolute;
		z-index: 5;
		top: calc(100% + 0.35rem);
		left: 0;
		right: 0;
		border: 1px solid var(--line);
		border-radius: 0.9rem;
		background: var(--cream);
		box-shadow: var(--shadow);
		overflow: hidden;
	}

	.suggestions {
		display: grid;
		margin: 0;
		padding: 0.3rem;
		list-style: none;
	}

	.suggestions button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		width: 100%;
		padding: 0.6rem 0.7rem;
		border: 0;
		border-radius: 0.6rem;
		background: transparent;
		color: var(--ink);
		font-size: 0.88rem;
		font-weight: 650;
		text-align: left;
	}

	.suggestions button:hover,
	.suggestions button.active {
		background: rgba(47, 74, 62, 0.1);
	}

	.alias-match {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--ink-soft);
		font-weight: 550;
	}

	.kind {
		flex: none;
		padding: 0.12rem 0.45rem;
		border-radius: 999px;
		background: rgba(212, 85, 51, 0.13);
		color: var(--russet-dark);
		font-size: 0.65rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.suggestion-message {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin: 0;
		padding: 0.7rem 0.8rem;
		color: var(--ink-soft);
		font-size: 0.85rem;
	}

	.suggestion-message p {
		margin: 0;
	}

	.suggestion-message[role='alert'] {
		color: var(--russet-dark);
	}

	.suggestion-message button {
		flex: none;
		padding: 0.35rem 0.7rem;
		border: 1px solid rgba(29, 36, 31, 0.2);
		border-radius: 999px;
		background: transparent;
		color: var(--ink);
		font-size: 0.78rem;
		font-weight: 700;
	}
</style>
