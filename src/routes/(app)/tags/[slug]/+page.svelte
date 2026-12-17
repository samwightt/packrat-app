<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import TagAutocomplete from '#lib/components/TagAutocomplete.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let editingName = $state(untrack(() => form?.action === 'rename' && 'error' in form));
	let nameDraft = $state(
		untrack(() => (form?.action === 'rename' && 'name' in form ? form.name : null) ?? data.tag.name)
	);
	let editingDescription = $state(untrack(() => form?.action === 'description' && 'error' in form));
	let descriptionDraft = $state(
		untrack(
			() =>
				(form?.action === 'description' && 'description' in form ? form.description : null) ??
				data.tag.description ??
				''
		)
	);
	let parentQuery = $state(
		untrack(() => (form?.action === 'addParent' && 'parent' in form ? form.parent : null) ?? '')
	);
	let confirmingDelete = $state(untrack(() => form?.action === 'delete'));

	const enhanceRename: SubmitFunction = () => {
		return async ({ result, update }) => {
			if (result.type === 'redirect') editingName = false;
			await update();
		};
	};

	const enhanceParent: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update();
			if (result.type === 'success') parentQuery = '';
		};
	};

	const enhanceDescription: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update();
			if (result.type === 'success') editingDescription = false;
		};
	};

	function startEditingName() {
		nameDraft = data.tag.name;
		editingName = true;
	}

	function cancelEditingName() {
		nameDraft = data.tag.name;
		editingName = false;
	}

	function startEditingDescription() {
		descriptionDraft = data.tag.description ?? '';
		editingDescription = true;
	}

	function cancelEditingDescription() {
		descriptionDraft = data.tag.description ?? '';
		editingDescription = false;
	}
</script>

<svelte:head>
	<title>{data.tag.name} — Packrat</title>
</svelte:head>

<p class="back-link">
	<a href={resolve('/(app)/tags')}><span aria-hidden="true">←</span> All tags</a>
</p>

<header class="tag-header">
	{#if editingName}
		<form class="rename-form" method="post" action="?/rename" use:enhance={enhanceRename}>
			<input type="hidden" name="tagId" value={data.tag.id} />
			<label for="tag-name">Tag name</label>
			<div class="rename-row">
				<input id="tag-name" name="name" type="text" autocomplete="off" bind:value={nameDraft} />
				<button class="primary" type="submit">Save name</button>
				<button class="secondary" type="button" onclick={cancelEditingName}>Cancel</button>
			</div>
			{#if form?.action === 'rename' && 'error' in form}
				<p class="field-error" role="alert">
					{form.error}
					{#if form.conflictingTag}
						<a href={resolve('/(app)/tags/[slug]', { slug: form.conflictingTag.slug })}>
							Open “{form.conflictingTag.name}”
						</a>
					{/if}
				</p>
			{/if}
		</form>
	{:else}
		<div class="title-row">
			<div>
				<p class="eyebrow">Tag</p>
				<h1>{data.tag.name}</h1>
			</div>
			<button class="edit-button" type="button" onclick={startEditingName}>Edit name</button>
		</div>
	{/if}
</header>

<section class="panel" aria-labelledby="description-heading">
	<div class="section-head">
		<h2 id="description-heading">Description</h2>
		{#if !editingDescription}
			<button class="edit-button" type="button" onclick={startEditingDescription}>
				{data.tag.description ? 'Edit description' : 'Add description'}
			</button>
		{/if}
	</div>

	{#if editingDescription}
		<form class="stack-form" method="post" action="?/description" use:enhance={enhanceDescription}>
			<input type="hidden" name="tagId" value={data.tag.id} />
			<label for="tag-description">Description</label>
			<textarea id="tag-description" name="description" rows="3" bind:value={descriptionDraft}
			></textarea>
			{#if form?.action === 'description' && 'error' in form}
				<p class="field-error" role="alert">{form.error}</p>
			{/if}
			<div class="form-actions">
				<button class="primary" type="submit">Save description</button>
				<button class="secondary" type="button" onclick={cancelEditingDescription}>Cancel</button>
			</div>
		</form>
	{:else if data.tag.description}
		<p class="description">{data.tag.description}</p>
		{#if form?.action === 'description' && 'saved' in form && form.saved}
			<p class="saved" role="status">Saved.</p>
		{/if}
	{:else}
		<p class="muted">No description yet.</p>
	{/if}
</section>

<section class="panel" aria-labelledby="aliases-heading">
	<div class="section-head">
		<div>
			<h2 id="aliases-heading">Aliases</h2>
			<p class="hint">Other names that resolve to this tag.</p>
		</div>
	</div>

	{#if data.aliases.length === 0}
		<p class="muted">No aliases yet.</p>
	{:else}
		<ul class="chip-list" aria-label="Aliases">
			{#each data.aliases as alias (alias.id)}
				<li class="chip">
					<span>{alias.name}</span>
					<form method="post" action="?/removeAlias">
						<input type="hidden" name="tagId" value={data.tag.id} />
						<input type="hidden" name="aliasId" value={alias.id} />
						<button class="chip-remove" type="submit" aria-label="Remove alias {alias.name}">
							×
						</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}

	{#if form?.action === 'removeAlias' && 'error' in form}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	<form class="add-row" method="post" action="?/addAlias" use:enhance>
		<input type="hidden" name="tagId" value={data.tag.id} />
		<div class="field grow">
			<label for="new-alias">Add an alias</label>
			<input
				id="new-alias"
				name="name"
				type="text"
				autocomplete="off"
				placeholder="e.g. Kittens"
				value={form?.action === 'addAlias' && 'name' in form ? form.name : ''}
			/>
		</div>
		<button class="primary" type="submit">Add alias</button>
	</form>
	{#if form?.action === 'addAlias' && 'error' in form}
		<p class="field-error" role="alert">
			{form.error}
			{#if form.conflictingTag}
				<a href={resolve('/(app)/tags/[slug]', { slug: form.conflictingTag.slug })}>
					Open “{form.conflictingTag.name}”
				</a>
			{/if}
		</p>
	{/if}
</section>

<section class="panel" aria-labelledby="parents-heading">
	<div class="section-head">
		<div>
			<h2 id="parents-heading">Parents</h2>
			<p class="hint">A tag can belong to more than one parent.</p>
		</div>
	</div>

	{#if data.parents.length === 0}
		<p class="muted">No parent tags yet.</p>
	{:else}
		<ul class="chip-list" aria-label="Parents">
			{#each data.parents as parent (parent.id)}
				<li class="chip">
					<a class="chip-link" href={resolve('/(app)/tags/[slug]', { slug: parent.slug })}>
						{parent.name}
					</a>
					<form method="post" action="?/removeParent">
						<input type="hidden" name="tagId" value={data.tag.id} />
						<input type="hidden" name="parentId" value={parent.id} />
						<button class="chip-remove" type="submit" aria-label="Remove parent {parent.name}">
							×
						</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}

	{#if form?.action === 'removeParent' && 'error' in form}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	<form class="add-row add-parent" method="post" action="?/addParent" use:enhance={enhanceParent}>
		<input type="hidden" name="tagId" value={data.tag.id} />
		<div class="grow">
			<TagAutocomplete
				id="parent-tag"
				name="parent"
				label="Add a parent"
				bind:value={parentQuery}
				excludedIds={[...data.parents.map((parent) => parent.id), data.tag.id]}
			/>
		</div>
		<button class="primary" type="submit">Add parent</button>
	</form>
	{#if form?.action === 'addParent' && 'error' in form}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}
</section>

<section class="panel" aria-labelledby="children-heading">
	<div class="section-head">
		<div>
			<h2 id="children-heading">Direct children</h2>
			<p class="hint">Tags that list this tag as a parent.</p>
		</div>
	</div>

	{#if data.children.length === 0}
		<p class="muted">No child tags yet.</p>
	{:else}
		<ul class="child-list" aria-label="Child tags">
			{#each data.children as child (child.id)}
				<li>
					<a href={resolve('/(app)/tags/[slug]', { slug: child.slug })}>
						{child.name}
						<span aria-hidden="true">→</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<section class="panel danger" aria-labelledby="delete-heading">
	<h2 id="delete-heading">Delete tag</h2>
	{#if confirmingDelete}
		<div class="delete-confirm">
			<p>
				Delete “{data.tag.name}”? Its aliases and parent links are removed. Child tags stay and lose
				this parent. This can’t be undone.
			</p>
			{#if form?.action === 'delete' && 'error' in form}
				<p class="field-error" role="alert">{form.error}</p>
			{/if}
			<form class="form-actions" method="post" action="?/delete" use:enhance>
				<input type="hidden" name="tagId" value={data.tag.id} />
				<button class="danger-button" type="submit">Delete permanently</button>
				<button class="secondary" type="button" onclick={() => (confirmingDelete = false)}>
					Cancel
				</button>
			</form>
		</div>
	{:else}
		<p class="muted">
			Deleting removes this tag’s aliases and parent links. Child tags stay and lose this parent.
		</p>
		<button class="danger-button" type="button" onclick={() => (confirmingDelete = true)}>
			Delete tag
		</button>
	{/if}
</section>

<style>
	.back-link {
		margin: 0 0 1.5rem;
	}

	.back-link a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-soft);
		font-size: 0.85rem;
		font-weight: 700;
		text-decoration: none;
	}

	.back-link a:hover {
		color: var(--pine);
	}

	.tag-header {
		padding-bottom: 1.8rem;
		border-bottom: 1px solid var(--line);
	}

	.title-row {
		display: flex;
		align-items: end;
		justify-content: space-between;
		gap: 1.5rem;
	}

	.eyebrow {
		margin: 0 0 0.55rem;
		color: var(--russet-dark);
		font-size: 0.75rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2.4rem, 5vw, 4.2rem);
		font-weight: 600;
		letter-spacing: -0.05em;
		line-height: 0.98;
	}

	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.4rem;
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	.rename-form,
	.stack-form {
		display: grid;
		gap: 0.65rem;
		max-width: 42rem;
	}

	label {
		color: var(--ink-soft);
		font-size: 0.78rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	input,
	textarea {
		width: 100%;
		border: 1px solid var(--line);
		border-radius: 0.9rem;
		background: var(--cream);
		color: var(--ink);
		font: inherit;
	}

	input {
		min-height: 2.9rem;
		padding: 0 1rem;
	}

	input#tag-name {
		font-family: var(--font-display);
		font-size: clamp(1.6rem, 3vw, 2.4rem);
		font-weight: 600;
		letter-spacing: -0.03em;
	}

	textarea {
		min-height: 6.5rem;
		padding: 0.8rem 1rem;
		line-height: 1.6;
		resize: vertical;
	}

	input:focus,
	textarea:focus {
		border-color: var(--pine);
	}

	.rename-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.6rem;
	}

	.rename-row input {
		flex: 1 1 220px;
	}

	.panel {
		display: grid;
		gap: 1rem;
		margin-top: 1.4rem;
		padding: 1.4rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: rgba(255, 250, 240, 0.58);
	}

	.section-head {
		display: flex;
		align-items: start;
		justify-content: space-between;
		gap: 1rem;
	}

	.hint {
		margin: 0.3rem 0 0;
		color: var(--ink-soft);
		font-size: 0.83rem;
	}

	.description {
		margin: 0;
		color: var(--ink);
		line-height: 1.65;
		white-space: pre-wrap;
	}

	.muted {
		margin: 0;
		color: var(--ink-soft);
		font-size: 0.88rem;
	}

	.saved {
		margin: 0;
		color: var(--pine);
		font-size: 0.8rem;
		font-weight: 750;
	}

	.edit-button,
	.secondary {
		min-height: 2.3rem;
		padding: 0 0.9rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		color: var(--ink-soft);
		font-size: 0.82rem;
		font-weight: 700;
		white-space: nowrap;
	}

	.edit-button:hover,
	.secondary:hover {
		border-color: rgba(29, 36, 31, 0.3);
		color: var(--ink);
	}

	.chip-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.25rem 0.3rem 0.25rem 0.8rem;
		border: 1px solid rgba(47, 74, 62, 0.24);
		border-radius: 999px;
		background: rgba(47, 74, 62, 0.08);
		color: var(--ink);
		font-size: 0.86rem;
		font-weight: 650;
	}

	.chip-link {
		text-decoration: none;
	}

	.chip-link:hover {
		color: var(--pine);
		text-decoration: underline;
	}

	.chip form {
		display: inline-flex;
		margin: 0;
	}

	.chip-remove {
		display: grid;
		place-items: center;
		width: 1.45rem;
		height: 1.45rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--ink-soft);
		font-size: 1rem;
		line-height: 1;
	}

	.chip-remove:hover {
		background: rgba(212, 85, 51, 0.14);
		color: var(--russet-dark);
	}

	.add-row {
		display: flex;
		align-items: end;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.add-parent {
		align-items: start;
	}

	.add-parent > button {
		margin-top: 1.55rem;
	}

	.grow {
		flex: 1 1 240px;
		min-width: 0;
	}

	.field {
		display: grid;
		gap: 0.4rem;
	}

	.form-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.55rem;
	}

	.primary,
	.danger-button {
		min-height: 2.75rem;
		padding: 0 1.15rem;
		border: 0;
		border-radius: 999px;
		font-weight: 750;
		white-space: nowrap;
	}

	.primary {
		background: var(--pine);
		color: var(--cream);
	}

	.primary:hover {
		background: #243a30;
	}

	.danger-button {
		min-height: 2.4rem;
		background: var(--russet);
		color: var(--cream);
	}

	.danger > .danger-button {
		justify-self: start;
	}

	.danger-button:hover {
		background: var(--russet-dark);
	}

	.field-error {
		margin: 0;
		color: var(--russet-dark);
		font-size: 0.84rem;
		line-height: 1.5;
	}

	.field-error a {
		font-weight: 750;
	}

	.child-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 1.2rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.child-list a {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--pine);
		font-weight: 700;
		text-decoration: none;
	}

	.child-list a:hover {
		text-decoration: underline;
	}

	.danger {
		border-color: rgba(212, 85, 51, 0.3);
		background: rgba(212, 85, 51, 0.05);
	}

	.delete-confirm {
		display: grid;
		gap: 0.85rem;
	}

	.delete-confirm p {
		margin: 0;
		color: var(--ink-soft);
		line-height: 1.6;
	}

	.delete-confirm .form-actions {
		align-items: center;
	}

	@media (max-width: 640px) {
		.title-row {
			align-items: flex-start;
			flex-direction: column;
		}

		.section-head {
			align-items: flex-start;
			flex-direction: column;
		}

		.add-parent > button {
			margin-top: 0;
		}
	}
</style>
