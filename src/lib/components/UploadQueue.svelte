<script lang="ts">
	import type { UploadEntry } from '#lib/components/image-upload.svelte.ts';

	interface Props {
		entries: UploadEntry[];
		onRetry: (key: string) => void;
		onDismiss: (key: string) => void;
	}

	let { entries, onRetry, onDismiss }: Props = $props();

	function removeLabel(entry: UploadEntry): string {
		return entry.status === 'error' && entry.itemId
			? `Remove ${entry.filename} and discard its pending item`
			: `Remove ${entry.filename} from the upload list`;
	}
</script>

{#if entries.length > 0}
	<ul class="queue" aria-label="Upload queue">
		{#each entries as entry (entry.key)}
			<li class="upload" data-status={entry.status}>
				<div class="upload-copy">
					<strong class="upload-name">{entry.filename}</strong>
					{#if entry.status === 'waiting'}
						<span class="upload-state">Waiting</span>
					{:else if entry.status === 'creating'}
						<span class="upload-state">Preparing the upload…</span>
					{:else if entry.status === 'uploading'}
						<span class="upload-state">Uploading {entry.progress}%</span>
						<progress max="100" value={entry.progress} aria-label={`Uploading ${entry.filename}`}
						></progress>
					{:else if entry.status === 'uploaded'}
						<span class="upload-state">Uploaded — it will be ready soon.</span>
					{:else}
						<span class="upload-state error" role="alert">{entry.error}</span>
					{/if}
				</div>
				{#if entry.status === 'error' && entry.retryable}
					<button class="action" type="button" onclick={() => onRetry(entry.key)}> Retry </button>
				{/if}
				{#if entry.status === 'uploaded' || entry.status === 'error'}
					<button
						class="action"
						type="button"
						onclick={() => onDismiss(entry.key)}
						aria-label={removeLabel(entry)}
					>
						Remove
					</button>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.queue {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.upload {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding: 0.7rem 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.72);
	}

	.upload[data-status='error'] {
		border-color: rgba(182, 61, 31, 0.4);
	}

	.upload-copy {
		display: grid;
		gap: 0.2rem;
		flex: 1 1 auto;
		min-width: 0;
	}

	.upload-name {
		font-size: 0.9rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.upload-state {
		color: var(--ink-soft);
		font-size: 0.78rem;
	}

	.upload-state.error {
		color: var(--russet-dark);
		font-weight: 650;
	}

	progress {
		width: min(240px, 100%);
		height: 0.4rem;
		border: none;
		border-radius: 999px;
		overflow: hidden;
		background: rgba(29, 36, 31, 0.12);
		accent-color: var(--russet);
	}

	.action {
		flex: 0 0 auto;
		padding: 0.4rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		color: var(--ink-soft);
		font-size: 0.78rem;
		font-weight: 650;
	}

	.action:hover {
		border-color: rgba(29, 36, 31, 0.3);
		color: var(--ink);
	}
</style>
