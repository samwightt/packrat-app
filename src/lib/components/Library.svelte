<script lang="ts">
	import { untrack } from 'svelte';
	import type { LibraryItem, LibraryPage } from '#lib/library.ts';

	interface Props {
		items: LibraryItem[];
		nextCursor: string | null;
		endpoint?: string;
		onUpload?: () => void;
	}

	let {
		items: serverItems,
		nextCursor: serverCursor,
		endpoint = '/api/items',
		onUpload
	}: Props = $props();

	let extraItems = $state<LibraryItem[]>([]);
	let cursor = $state<string | null>(untrack(() => serverCursor));
	let loading = $state(false);
	let loadError = $state<string | null>(null);

	let lastServerItems = untrack(() => serverItems);
	let lastServerCursor = untrack(() => serverCursor);
	let generation = 0;
	let activeRequest = 0;

	let items = $derived.by(() => {
		const seen = new Set<string>();
		return [...serverItems, ...extraItems].filter((item) => {
			if (seen.has(item.id)) return false;
			seen.add(item.id);
			return true;
		});
	});

	// A library refresh replaces the initial server page; drop locally appended pages so the
	// next load continues from the fresh cursor.
	$effect.pre(() => {
		const nextItems = serverItems;
		const nextCursor = serverCursor;
		if (nextItems === lastServerItems && nextCursor === lastServerCursor) return;

		lastServerItems = nextItems;
		lastServerCursor = nextCursor;
		generation += 1;
		activeRequest = 0;
		extraItems = [];
		cursor = nextCursor;
		loading = false;
		loadError = null;
	});

	class LibraryRequestError extends Error {}

	async function loadMore() {
		if (!cursor || loading) return;

		const requestGeneration = generation;
		const requestId = ++activeRequest;
		loading = true;
		loadError = null;

		try {
			const query = new URLSearchParams({ cursor }).toString();
			const response = await fetch(`${endpoint}?${query}`);
			if (!response.ok) {
				throw new LibraryRequestError(
					await responseMessage(response, 'Could not load more items.')
				);
			}

			const page = (await response.json()) as LibraryPage;
			if (requestGeneration !== generation || requestId !== activeRequest) return;

			extraItems = [...extraItems, ...page.items];
			cursor = page.nextCursor;
		} catch (error) {
			if (requestGeneration !== generation || requestId !== activeRequest) return;

			loadError =
				error instanceof LibraryRequestError
					? error.message
					: 'Could not load more items. Check your connection and try again.';
		} finally {
			if (requestGeneration === generation && requestId === activeRequest) loading = false;
		}
	}

	async function responseMessage(response: Response, fallback: string) {
		try {
			const body = (await response.json()) as { message?: unknown };
			if (typeof body.message === 'string' && body.message) return body.message;
		} catch {
			// Not a JSON error body; use the fallback message.
		}
		return fallback;
	}
</script>

{#if items.length === 0}
	<section class="empty" aria-labelledby="empty-title">
		<div class="empty-art" aria-hidden="true">
			<div class="tile one"></div>
			<div class="tile two"></div>
			<div class="tile three"></div>
			<div class="card-outline"></div>
		</div>
		<div class="empty-copy">
			<p class="marker">A quiet beginning</p>
			<h2 id="empty-title">Your first save will live here.</h2>
			<p class="empty-body">
				Drop images above or choose them from your computer. They show up here right away while
				Packrat gets them ready.
			</p>
			<button class="empty-cta" type="button" onclick={() => onUpload?.()}>
				<span aria-hidden="true">+</span>
				Upload an image
			</button>
		</div>
	</section>
{:else}
	<section class="library" aria-labelledby="library-title">
		<div class="library-head">
			<h2 id="library-title">Recent saves</h2>
			<p class="library-count" aria-live="polite">
				{#if cursor}
					Showing the newest {items.length}
				{:else}
					{items.length}
					{items.length === 1 ? 'item' : 'items'}
				{/if}
			</p>
		</div>
		<ul class="grid" aria-label="Library items">
			{#each items as item, index (item.id)}
				<li class="card" data-status={item.imageStatus ?? 'ready'}>
					<div class="card-art">
						{#if item.kind === 'image' && (item.imageStatus === 'pending' || item.imageStatus === 'processing')}
							<div class="placeholder pending">
								<span class="pending-dots" aria-hidden="true">···</span>
								<span>
									{item.imageStatus === 'pending' ? 'Waiting for processing' : 'Processing'}
								</span>
							</div>
						{:else if item.kind === 'image'}
							<div class="placeholder tone-{index % 3}"></div>
						{:else}
							<div class="placeholder note"></div>
						{/if}
					</div>
					<div class="card-copy">
						<h3 class="card-title">
							{item.title ?? (item.kind === 'image' ? 'Untitled image' : 'Untitled note')}
						</h3>
						<span class="card-meta">
							{#if item.imageStatus === 'pending'}
								Pending
							{:else if item.imageStatus === 'processing'}
								Processing
							{:else if item.imageStatus === 'failed'}
								Could not process
							{:else if item.kind === 'image'}
								Image
							{:else}
								Note
							{/if}
						</span>
					</div>
				</li>
			{/each}
		</ul>

		{#if loadError || cursor}
			<div class="pagination">
				{#if loadError}
					<div class="load-error" role="alert">
						<p>{loadError}</p>
						<button class="retry" type="button" onclick={loadMore}>Try again</button>
					</div>
				{:else}
					<button
						class="load-more"
						type="button"
						onclick={loadMore}
						disabled={loading}
						aria-busy={loading}
					>
						{loading ? 'Loading more…' : 'Load more'}
					</button>
				{/if}
			</div>
		{/if}
	</section>
{/if}

<style>
	.empty-cta {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 3rem;
		margin-top: 1.5rem;
		padding: 0 1.25rem;
		border: 0;
		border-radius: 999px;
		background: var(--russet);
		color: var(--cream);
		font-weight: 700;
	}

	.empty-cta:hover {
		background: var(--russet-dark);
	}

	.empty-cta span {
		font-size: 1.2rem;
		line-height: 1;
	}

	.library {
		margin-top: 2.5rem;
	}

	.library-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.1rem;
	}

	.library-head h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	.library-count {
		margin: 0;
		color: var(--ink-soft);
		font-size: 0.8rem;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 1.1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.card {
		display: grid;
		gap: 0.55rem;
		padding: 0.7rem 0.7rem 0.85rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.72);
	}

	.card-art {
		aspect-ratio: 4 / 3;
	}

	.placeholder {
		display: grid;
		place-content: center;
		gap: 0.35rem;
		width: 100%;
		height: 100%;
		border-radius: 0.8rem;
		color: var(--russet-dark);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-align: center;
		text-transform: uppercase;
	}

	.placeholder.pending {
		border: 1.5px dashed rgba(29, 36, 31, 0.28);
		background: rgba(235, 226, 208, 0.55);
	}

	.pending-dots {
		font-size: 1.4rem;
		line-height: 0.6;
		letter-spacing: 0.2em;
	}

	.placeholder.tone-0 {
		background: linear-gradient(145deg, #e9d4b5, #bfc7ad);
	}

	.placeholder.tone-1 {
		background: linear-gradient(145deg, #f2d48f, #d96847);
	}

	.placeholder.tone-2 {
		background: linear-gradient(145deg, #bfc7ad, #2f4a3e);
	}

	.placeholder.note {
		border: 1px solid var(--line);
		background:
			repeating-linear-gradient(transparent 0 1.35rem, rgba(29, 36, 31, 0.12) 1.35rem 1.4rem),
			rgba(255, 250, 240, 0.85);
	}

	.card-copy {
		display: grid;
		gap: 0.15rem;
		min-width: 0;
	}

	.card-title {
		margin: 0;
		font-size: 0.88rem;
		font-weight: 650;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.card-meta {
		color: var(--ink-soft);
		font-size: 0.73rem;
	}

	.pagination {
		display: flex;
		justify-content: center;
		margin-top: 1.6rem;
	}

	.load-more,
	.retry {
		min-height: 2.6rem;
		padding: 0 1.25rem;
		border: 1px solid rgba(29, 36, 31, 0.2);
		border-radius: 999px;
		background: rgba(255, 250, 240, 0.72);
		color: var(--ink);
		font-weight: 700;
		transition:
			border-color 150ms ease,
			color 150ms ease,
			background 150ms ease;
	}

	.load-more:hover:not(:disabled),
	.retry:hover {
		border-color: var(--pine);
		color: var(--pine);
	}

	.load-more:disabled {
		cursor: progress;
		opacity: 0.65;
	}

	.load-error {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.65rem 0.65rem 0.65rem 1rem;
		border: 1px solid rgba(212, 85, 51, 0.3);
		border-radius: var(--radius-md);
		background: rgba(212, 85, 51, 0.08);
		color: var(--russet-dark);
		font-size: 0.88rem;
	}

	.load-error p {
		margin: 0;
	}

	.empty {
		display: grid;
		grid-template-columns: minmax(0, 0.85fr) minmax(0, 1fr);
		align-items: center;
		gap: clamp(2rem, 7vw, 6rem);
		min-height: 410px;
		margin-top: 3rem;
		padding: clamp(1.5rem, 4vw, 3rem);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: rgba(255, 250, 240, 0.42);
	}

	.empty-art {
		position: relative;
		height: 280px;
	}

	.tile {
		position: absolute;
		border: 1px solid rgba(29, 36, 31, 0.16);
		border-radius: 1rem;
		box-shadow: var(--shadow);
	}

	.tile.one {
		top: 11%;
		left: 10%;
		width: 42%;
		height: 50%;
		background:
			radial-gradient(circle at 70% 28%, #f6b653 0 13%, transparent 14%),
			linear-gradient(145deg, #e9d4b5, #bfc7ad);
		transform: rotate(-7deg);
	}

	.tile.two {
		top: 42%;
		right: 9%;
		width: 44%;
		height: 43%;
		background: #d96847;
		transform: rotate(6deg);
	}

	.tile.three {
		top: 14%;
		right: 18%;
		width: 31%;
		height: 43%;
		background: #f2d48f;
		transform: rotate(3deg);
	}

	.card-outline {
		position: absolute;
		bottom: 1%;
		left: 34%;
		width: 43%;
		height: 45%;
		border: 1.5px dashed rgba(29, 36, 31, 0.27);
		border-radius: 1rem;
		background: rgba(255, 250, 240, 0.7);
		transform: rotate(-2deg);
	}

	.empty-copy {
		max-width: 31rem;
	}

	.marker {
		margin: 0 0 0.7rem;
		color: var(--pine);
		font-size: 0.74rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	.empty h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2rem, 3.8vw, 3.1rem);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.05;
	}

	.empty-body {
		margin: 1.2rem 0 0;
		color: var(--ink-soft);
		font-size: 1rem;
		line-height: 1.7;
	}

	@media (max-width: 800px) {
		.empty {
			grid-template-columns: 1fr;
		}

		.empty-art {
			height: 230px;
		}
	}
</style>
