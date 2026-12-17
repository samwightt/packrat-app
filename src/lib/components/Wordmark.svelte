<script lang="ts">
	import { resolve } from '$app/paths';

	let { compact = false }: { compact?: boolean } = $props();
</script>

<a class="wordmark" href={resolve('/(app)')} aria-label="Packrat home">
	<span class="mark" aria-hidden="true">
		<span class="mark-card dark"></span>
		<span class="mark-card light"></span>
	</span>
	{#if !compact}
		<span>Packrat</span>
	{/if}
</a>

<style>
	.wordmark {
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
		color: var(--ink);
		font-family: var(--font-display);
		font-size: 1.45rem;
		font-weight: 700;
		letter-spacing: -0.03em;
		text-decoration: none;
	}

	.mark {
		position: relative;
		width: 2rem;
		height: 2rem;
		flex: 0 0 auto;
	}

	.mark-card {
		position: absolute;
		width: 1.25rem;
		height: 1.55rem;
		border-radius: 0.35rem;
		border: 1.5px solid var(--ink);
	}

	.mark-card.dark {
		left: 0.1rem;
		top: 0.05rem;
		background: var(--pine);
		transform: rotate(-9deg);
	}

	.mark-card.light {
		right: 0.08rem;
		bottom: 0.04rem;
		background: var(--russet);
		transform: rotate(8deg);
	}
</style>
