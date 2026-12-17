<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import TagList from '#lib/components/TagList.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let showNewTag = $state(untrack(() => form?.action === 'create' && 'error' in form));
	let nameInput: HTMLInputElement | undefined = $state();

	$effect(() => {
		if (showNewTag) nameInput?.focus();
	});
</script>

<svelte:head>
	<title>Tags — Packrat</title>
</svelte:head>

<div class="heading">
	<div>
		<p class="eyebrow">Your tags</p>
		<h1>Keep things easy to find.</h1>
	</div>
	<button
		class="new-tag-toggle"
		type="button"
		aria-expanded={showNewTag}
		aria-controls="new-tag-panel"
		onclick={() => (showNewTag = !showNewTag)}
	>
		<span aria-hidden="true">{showNewTag ? '×' : '+'}</span>
		{showNewTag ? 'Close' : 'New tag'}
	</button>
</div>

{#if showNewTag}
	<section id="new-tag-panel" class="new-tag-panel" aria-label="Create a tag">
		<form method="post" action="?/create" use:enhance>
			<div class="field">
				<label for="new-tag-name">Tag name</label>
				<input
					id="new-tag-name"
					name="name"
					type="text"
					autocomplete="off"
					placeholder="e.g. Travel photos"
					bind:this={nameInput}
					value={form?.action === 'create' ? form.name : ''}
				/>
				{#if form?.action === 'create' && form.error}
					<p class="field-error" role="alert">
						{form.error}
						{#if form.conflictingTag}
							<a href={resolve('/(app)/tags/[slug]', { slug: form.conflictingTag.slug })}>
								Open “{form.conflictingTag.name}”
							</a>
						{/if}
					</p>
				{/if}
			</div>
			<div class="form-actions">
				<button class="primary" type="submit">Create tag</button>
				<button class="secondary" type="button" onclick={() => (showNewTag = false)}>
					Cancel
				</button>
			</div>
		</form>
	</section>
{/if}

<TagList tags={data.tags} />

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

	.new-tag-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.9rem;
		padding: 0 1.2rem;
		border: 0;
		border-radius: 999px;
		background: var(--russet);
		color: var(--cream);
		font-weight: 750;
		white-space: nowrap;
		transition: background 150ms ease;
	}

	.new-tag-toggle:hover {
		background: var(--russet-dark);
	}

	.new-tag-toggle span {
		font-size: 1.2rem;
		line-height: 1;
	}

	.new-tag-panel {
		margin-top: 2rem;
		padding: 1.4rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.7);
	}

	.new-tag-panel form {
		display: flex;
		align-items: end;
		flex-wrap: wrap;
		gap: 1rem;
	}

	.field {
		display: grid;
		flex: 1 1 280px;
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
		min-height: 2.9rem;
		padding: 0 1rem;
		border: 1px solid var(--line);
		border-radius: 0.9rem;
		background: var(--cream);
		color: var(--ink);
	}

	input:focus {
		border-color: var(--pine);
	}

	.field-error {
		margin: 0.15rem 0 0;
		color: var(--russet-dark);
		font-size: 0.82rem;
		line-height: 1.45;
	}

	.field-error a {
		font-weight: 750;
	}

	.form-actions {
		display: flex;
		gap: 0.55rem;
	}

	.primary,
	.secondary {
		min-height: 2.9rem;
		padding: 0 1.15rem;
		border-radius: 999px;
		font-weight: 750;
		white-space: nowrap;
	}

	.primary {
		border: 0;
		background: var(--pine);
		color: var(--cream);
	}

	.primary:hover {
		background: #243a30;
	}

	.secondary {
		border: 1px solid var(--line);
		background: transparent;
		color: var(--ink-soft);
	}

	.secondary:hover {
		border-color: rgba(29, 36, 31, 0.3);
		color: var(--ink);
	}

	@media (max-width: 800px) {
		.heading {
			align-items: flex-start;
			flex-direction: column;
			gap: 1.2rem;
		}
	}
</style>
