<script lang="ts">
	import NoteEditor from '#lib/components/NoteEditor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.note.title ? `${data.note.title} — Packrat` : 'Untitled note — Packrat'}</title>
</svelte:head>

{#key data.note.id}
	<NoteEditor initial={data.note} />
{/key}
