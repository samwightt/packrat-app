<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import ImageUploader from '#lib/components/ImageUploader.svelte';
	import Wordmark from '#lib/components/Wordmark.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let initial = $derived(data.user.name.trim().charAt(0).toUpperCase() || 'P');
	let uploader: ReturnType<typeof ImageUploader> | undefined = $state();

	function refreshLibrary() {
		void invalidateAll();
	}
</script>

<svelte:head>
	<title>Your library — Packrat</title>
</svelte:head>

<div class="shell">
	<header>
		<Wordmark />
		<div class="account">
			<span class="avatar" aria-hidden="true">{initial}</span>
			<span class="account-copy">
				<strong>{data.user.name}</strong>
				<small>{data.user.email}</small>
			</span>
			<form method="post" use:enhance>
				<button class="sign-out" type="submit">Sign out</button>
			</form>
		</div>
	</header>

	<main>
		<div class="heading">
			<div>
				<p class="eyebrow">Your library</p>
				<h1>Good things, kept close.</h1>
			</div>
		</div>

		<ImageUploader bind:this={uploader} onCreated={refreshLibrary} onDiscarded={refreshLibrary} />

		{#if data.items.length === 0}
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
					<button class="empty-cta" type="button" onclick={() => uploader?.chooseFiles()}>
						<span aria-hidden="true">+</span>
						Upload an image
					</button>
				</div>
			</section>
		{:else}
			<section class="library" aria-labelledby="library-title">
				<div class="library-head">
					<h2 id="library-title">Recent saves</h2>
					<p class="library-count">
						{#if data.nextCursor}
							Showing the newest {data.items.length}
						{:else}
							{data.items.length}
							{data.items.length === 1 ? 'item' : 'items'}
						{/if}
					</p>
				</div>
				<ul class="grid" aria-label="Library items">
					{#each data.items as item, index (item.id)}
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
			</section>
		{/if}
	</main>
</div>

<style>
	.shell {
		width: min(1160px, calc(100% - 2.5rem));
		margin: 0 auto;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: 1.4rem 0;
		border-bottom: 1px solid var(--line);
	}

	.account {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.avatar {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 50%;
		background: var(--russet);
		color: var(--cream);
		font-family: var(--font-display);
		font-weight: 700;
	}

	.account-copy {
		display: grid;
		gap: 0.08rem;
		line-height: 1.2;
	}

	.account-copy strong {
		font-size: 0.87rem;
	}

	.account-copy small {
		color: var(--ink-soft);
		font-size: 0.75rem;
	}

	.account form {
		margin-left: 0.4rem;
	}

	.sign-out {
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		color: var(--ink-soft);
		font-size: 0.8rem;
		font-weight: 650;
	}

	.sign-out:hover {
		border-color: rgba(29, 36, 31, 0.3);
		color: var(--ink);
	}

	main {
		padding: 3.5rem 0 4rem;
	}

	.heading {
		display: flex;
		align-items: end;
		justify-content: space-between;
		gap: 2rem;
	}

	.eyebrow {
		margin: 0 0 0.65rem;
		color: var(--russet-dark);
		font-size: 0.75rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2.6rem, 5.5vw, 4.7rem);
		font-weight: 600;
		letter-spacing: -0.05em;
		line-height: 0.98;
	}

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
		.account-copy {
			display: none;
		}

		.heading {
			align-items: flex-start;
			flex-direction: column;
		}

		.empty {
			grid-template-columns: 1fr;
		}

		.empty-art {
			height: 230px;
		}
	}

	@media (max-width: 520px) {
		.shell {
			width: min(100% - 1.5rem, 1160px);
		}

		.avatar {
			display: none;
		}

		.account {
			gap: 0.4rem;
		}

		main {
			padding-top: 2.2rem;
		}
	}
</style>
