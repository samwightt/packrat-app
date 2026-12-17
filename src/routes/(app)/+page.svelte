<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import ImageUploader from '#lib/components/ImageUploader.svelte';
	import Library from '#lib/components/Library.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let uploader: ReturnType<typeof ImageUploader> | undefined = $state();

	function refreshLibrary() {
		void invalidateAll();
	}
</script>

<svelte:head>
	<title>Your library — Packrat</title>
</svelte:head>

<div class="heading">
	<div>
		<p class="eyebrow">Your library</p>
		<h1>Good things, kept close.</h1>
	</div>
</div>

<ImageUploader bind:this={uploader} onCreated={refreshLibrary} onDiscarded={refreshLibrary} />

<Library items={data.items} nextCursor={data.nextCursor} onUpload={() => uploader?.chooseFiles()} />

<style>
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

	@media (max-width: 800px) {
		.heading {
			align-items: flex-start;
			flex-direction: column;
		}
	}
</style>
