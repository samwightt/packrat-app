<script lang="ts">
	import { resolve } from '$app/paths';
	import type { TagListItem } from '#lib/tags.ts';

	let { tags }: { tags: TagListItem[] } = $props();

	let filter = $state('');

	let normalizedFilter = $derived(filter.trim().toLowerCase());
	let filtered = $derived(
		normalizedFilter
			? tags.filter(
					(tag) =>
						tag.name.toLowerCase().includes(normalizedFilter) ||
						tag.aliases.some((alias) => alias.name.toLowerCase().includes(normalizedFilter))
				)
			: tags
	);
</script>

{#if tags.length === 0}
	<section class="empty" aria-labelledby="tags-empty-title">
		<p class="marker">A clean slate</p>
		<h2 id="tags-empty-title">No tags yet.</h2>
		<p class="empty-body">
			Tags keep related saves together. Create one above, then give it aliases and parents to make
			it easy to find.
		</p>
	</section>
{:else}
	<div class="tag-browser">
		<div class="filter-row">
			<label class="filter-label" for="tag-filter">Filter tags</label>
			<input
				id="tag-filter"
				class="filter-input"
				type="search"
				placeholder="Type a name or alias…"
				autocomplete="off"
				bind:value={filter}
			/>
			<p class="filter-count" aria-live="polite">
				{#if normalizedFilter}
					{filtered.length} of {tags.length}
				{:else}
					{tags.length} {tags.length === 1 ? 'tag' : 'tags'}
				{/if}
			</p>
		</div>

		{#if filtered.length === 0}
			<div class="no-matches">
				<p>No tags match “{filter.trim()}”.</p>
				<button type="button" class="clear-filter" onclick={() => (filter = '')}>
					Clear filter
				</button>
			</div>
		{:else}
			<ul class="tag-list" aria-label="Tags">
				{#each filtered as tag (tag.id)}
					<li>
						<a class="tag-row" href={resolve('/(app)/tags/[slug]', { slug: tag.slug })}>
							<span class="tag-copy">
								<span class="tag-name">{tag.name}</span>
								{#if tag.aliases.length > 0}
									<span class="tag-aliases">
										also known as {tag.aliases.map((alias) => alias.name).join(', ')}
									</span>
								{/if}
							</span>
							<span class="tag-open" aria-hidden="true">Open →</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}

<style>
	.tag-browser {
		margin-top: 2.5rem;
	}

	.filter-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem 1rem;
		padding-bottom: 1.1rem;
		border-bottom: 1px solid var(--line);
	}

	.filter-label {
		color: var(--ink-soft);
		font-size: 0.78rem;
		font-weight: 800;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	.filter-input {
		flex: 1 1 240px;
		max-width: 26rem;
		min-height: 2.6rem;
		padding: 0 1rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: rgba(255, 250, 240, 0.72);
		color: var(--ink);
	}

	.filter-input:focus {
		border-color: var(--pine);
		background: var(--cream);
	}

	.filter-count {
		margin: 0 0 0 auto;
		color: var(--ink-soft);
		font-size: 0.8rem;
	}

	.tag-list {
		display: grid;
		gap: 0.65rem;
		margin: 1.2rem 0 0;
		padding: 0;
		list-style: none;
	}

	.tag-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.15rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.66);
		color: var(--ink);
		text-decoration: none;
		transition:
			border-color 150ms ease,
			background 150ms ease,
			transform 150ms ease;
	}

	.tag-row:hover {
		border-color: rgba(47, 74, 62, 0.45);
		background: var(--cream);
		transform: translateY(-1px);
	}

	.tag-copy {
		display: grid;
		gap: 0.2rem;
		min-width: 0;
	}

	.tag-name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.tag-aliases {
		color: var(--ink-soft);
		font-size: 0.8rem;
	}

	.tag-open {
		flex: none;
		color: var(--russet-dark);
		font-size: 0.78rem;
		font-weight: 750;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.no-matches {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 1.2rem;
		padding: 1rem 1.15rem;
		border: 1px dashed rgba(29, 36, 31, 0.24);
		border-radius: var(--radius-md);
		color: var(--ink-soft);
	}

	.no-matches p {
		margin: 0;
	}

	.clear-filter {
		flex: none;
		min-height: 2.3rem;
		padding: 0 1rem;
		border: 1px solid rgba(29, 36, 31, 0.2);
		border-radius: 999px;
		background: transparent;
		color: var(--ink);
		font-size: 0.82rem;
		font-weight: 700;
	}

	.clear-filter:hover {
		border-color: var(--pine);
		color: var(--pine);
	}

	.empty {
		margin-top: 2.75rem;
		padding: clamp(1.5rem, 4vw, 2.5rem);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: rgba(255, 250, 240, 0.42);
	}

	.marker {
		margin: 0 0 0.65rem;
		color: var(--pine);
		font-size: 0.74rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	.empty h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2rem, 3.6vw, 2.8rem);
		font-weight: 600;
		letter-spacing: -0.04em;
	}

	.empty-body {
		max-width: 36rem;
		margin: 1rem 0 0;
		color: var(--ink-soft);
		line-height: 1.7;
	}
</style>
