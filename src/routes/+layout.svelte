<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#f6f1e7" />
	<meta
		name="description"
		content="Packrat is a visual home for the links, images, and ideas you want to remember."
	/>
</svelte:head>

{@render children()}
