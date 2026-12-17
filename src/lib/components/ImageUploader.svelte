<script lang="ts">
	import {
		createImageUploadQueue,
		type UploadCreatedItem
	} from '#lib/components/image-upload.svelte.ts';
	import UploadQueue from '#lib/components/UploadQueue.svelte';
	import { IMAGE_FILE_ACCEPT } from '#lib/validation/images.ts';

	interface Props {
		onCreated?: (item: UploadCreatedItem) => void;
		onDiscarded?: (itemId: string) => void;
	}

	let { onCreated, onDiscarded }: Props = $props();

	const queue = createImageUploadQueue({
		onCreated: (item) => onCreated?.(item),
		onDiscarded: (itemId) => onDiscarded?.(itemId)
	});
	let dragActive = $state(false);
	let dragDepth = 0;
	let fileInput: HTMLInputElement | undefined = $state();

	function hasFiles(event: DragEvent): boolean {
		return Array.from(event.dataTransfer?.types ?? []).includes('Files');
	}

	function onDragEnter(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		dragDepth += 1;
		dragActive = true;
	}

	function onDragOver(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dragActive = true;
	}

	function onDragLeave(event: DragEvent) {
		if (!hasFiles(event)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) dragActive = false;
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		dragDepth = 0;
		dragActive = false;
		const dropped = event.dataTransfer?.files;
		if (dropped?.length) queue.addFiles(Array.from(dropped));
	}

	export function chooseFiles() {
		fileInput?.click();
	}

	function onPick(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (input.files?.length) queue.addFiles(Array.from(input.files));
		input.value = '';
	}
</script>

<section class="uploader" aria-label="Upload images">
	<div
		class="dropzone"
		class:dragging={dragActive}
		role="region"
		aria-label="Drop images to upload"
		ondragenter={onDragEnter}
		ondragover={onDragOver}
		ondragleave={onDragLeave}
		ondrop={onDrop}
	>
		<div class="drop-copy">
			<p class="drop-title">Add images</p>
			<p class="drop-detail">
				Drop files here, or choose them from your computer. JPEG, PNG, WebP, GIF, HEIC, or HEIF, up
				to 50 MB each.
			</p>
		</div>
		<button class="choose" type="button" onclick={chooseFiles}>Choose images</button>
		<input
			bind:this={fileInput}
			class="visually-hidden"
			type="file"
			multiple
			accept={IMAGE_FILE_ACCEPT}
			aria-label="Choose images to upload"
			onchange={onPick}
		/>
	</div>

	<UploadQueue
		entries={queue.entries}
		onRetry={(key) => queue.retry(key)}
		onDismiss={(key) => {
			void queue.dismiss(key);
		}}
	/>
</section>

<style>
	.uploader {
		display: grid;
		gap: 0.9rem;
		margin-top: 2.4rem;
	}

	.dropzone {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: 1.35rem 1.6rem;
		border: 1.5px dashed rgba(29, 36, 31, 0.28);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.5);
		transition:
			border-color 150ms ease,
			background 150ms ease;
	}

	.dropzone.dragging {
		border-color: var(--russet);
		background: rgba(212, 85, 51, 0.09);
	}

	.drop-title {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.35rem;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.drop-detail {
		margin: 0.3rem 0 0;
		color: var(--ink-soft);
		font-size: 0.85rem;
		line-height: 1.5;
	}

	.choose {
		flex: 0 0 auto;
		padding: 0.7rem 1.15rem;
		border: 1px solid transparent;
		border-radius: 999px;
		background: var(--pine);
		color: var(--cream);
		font-weight: 700;
	}

	.choose:hover {
		background: #24392f;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	@media (max-width: 640px) {
		.dropzone {
			align-items: flex-start;
			flex-direction: column;
		}
	}
</style>
