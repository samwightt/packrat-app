<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import Wordmark from './Wordmark.svelte';

	let {
		title,
		intro,
		alternateText,
		alternateHref,
		alternateLabel,
		children
	}: {
		title: string;
		intro: string;
		alternateText: string;
		alternateHref: string;
		alternateLabel: string;
		children: Snippet;
	} = $props();
</script>

<div class="auth-page">
	<aside class="story">
		<Wordmark />
		<div class="story-copy">
			<p class="kicker">Your better memory</p>
			<blockquote>
				“A collection is a conversation between who you were and who you are becoming.”
			</blockquote>
			<p class="story-note">
				Keep the things that made you pause. They are trying to tell you something.
			</p>
		</div>
		<div class="swatches" aria-hidden="true">
			<span class="swatch a"></span>
			<span class="swatch b"></span>
			<span class="swatch c"></span>
			<span class="swatch d"></span>
		</div>
	</aside>

	<main class="auth-main">
		<div class="auth-panel">
			<div class="mobile-brand"><Wordmark /></div>
			<h1>{title}</h1>
			<p class="intro">{intro}</p>

			{@render children()}

			<p class="alternate">
				{alternateText}
				<a href={alternateHref}>{alternateLabel}</a>
			</p>
		</div>
	</main>
</div>

<style>
	.auth-page {
		display: grid;
		grid-template-columns: minmax(340px, 0.9fr) minmax(0, 1.1fr);
		min-height: 100vh;
	}

	.story {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		overflow: hidden;
		padding: clamp(1.5rem, 4vw, 3rem);
		background: var(--pine);
		color: var(--cream);
	}

	.story::after {
		position: absolute;
		right: -14%;
		bottom: 9%;
		width: 62%;
		aspect-ratio: 1;
		border: 1px solid rgba(255, 250, 240, 0.22);
		border-radius: 48% 52% 57% 43% / 44% 41% 59% 56%;
		content: '';
		transform: rotate(18deg);
	}

	.story :global(.wordmark) {
		color: var(--cream);
	}

	.story :global(.mark-card) {
		border-color: var(--cream);
	}

	.story :global(.mark-card.dark) {
		background: var(--russet);
	}

	.story :global(.mark-card.light) {
		background: #f2d48f;
	}

	.story-copy {
		position: relative;
		z-index: 1;
		max-width: 30rem;
	}

	.kicker {
		margin: 0 0 1rem;
		color: #f2d48f;
		font-size: 0.74rem;
		font-weight: 800;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	blockquote {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2rem, 3.6vw, 3.3rem);
		letter-spacing: -0.04em;
		line-height: 1.08;
	}

	.story-note {
		max-width: 25rem;
		margin: 1.5rem 0 0;
		color: rgba(255, 250, 240, 0.72);
		line-height: 1.65;
	}

	.swatches {
		position: relative;
		z-index: 1;
		display: flex;
		gap: 0.55rem;
	}

	.swatch {
		width: 2.8rem;
		height: 2.8rem;
		border: 1px solid rgba(255, 250, 240, 0.28);
		border-radius: 0.8rem;
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
	}

	.swatch.a {
		background: #d96847;
		transform: rotate(-7deg);
	}

	.swatch.b {
		background: #f2d48f;
		transform: rotate(4deg);
	}

	.swatch.c {
		background: #9fb2a2;
		transform: rotate(-3deg);
	}

	.swatch.d {
		background: #f6f1e7;
		transform: rotate(8deg);
	}

	.auth-main {
		display: grid;
		place-items: center;
		padding: 2rem 1.25rem;
	}

	.auth-panel {
		width: min(100%, 27rem);
	}

	.mobile-brand {
		display: none;
		margin-bottom: 2rem;
	}

	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(2.4rem, 4.5vw, 3.5rem);
		font-weight: 600;
		letter-spacing: -0.045em;
		line-height: 1;
	}

	.intro {
		margin: 1rem 0 2rem;
		color: var(--ink-soft);
		line-height: 1.6;
	}

	.alternate {
		margin: 1.4rem 0 0;
		color: var(--ink-soft);
		font-size: 0.9rem;
		text-align: center;
	}

	.alternate a {
		color: var(--ink);
		font-weight: 700;
		text-underline-offset: 3px;
	}

	.alternate a:hover {
		color: var(--russet-dark);
	}

	:global(.auth-form) {
		display: grid;
		gap: 1.1rem;
	}

	:global(.auth-form label) {
		display: grid;
		gap: 0.42rem;
		color: var(--ink);
		font-size: 0.83rem;
		font-weight: 700;
	}

	:global(.auth-form input) {
		width: 100%;
		min-height: 3rem;
		padding: 0 0.95rem;
		border: 1px solid rgba(29, 36, 31, 0.22);
		border-radius: 0.75rem;
		background: rgba(255, 250, 240, 0.78);
		color: var(--ink);
		box-shadow: inset 0 1px 2px rgba(67, 48, 25, 0.04);
	}

	:global(.auth-form input:hover) {
		border-color: rgba(29, 36, 31, 0.38);
	}

	:global(.auth-form button) {
		min-height: 3.2rem;
		margin-top: 0.35rem;
		border: 1px solid var(--ink);
		border-radius: 999px;
		background: var(--ink);
		box-shadow: 0 6px 0 rgba(29, 36, 31, 0.11);
		color: var(--cream);
		font-weight: 700;
		transition:
			transform 160ms ease,
			background 160ms ease;
	}

	:global(.auth-form button:hover) {
		background: var(--pine);
		transform: translateY(-1px);
	}

	:global(.form-error) {
		margin: 0;
		padding: 0.75rem 0.9rem;
		border: 1px solid rgba(182, 61, 31, 0.28);
		border-radius: 0.65rem;
		background: rgba(212, 85, 51, 0.09);
		color: #8e2f17;
		font-size: 0.88rem;
		line-height: 1.45;
	}

	@media (max-width: 800px) {
		.auth-page {
			grid-template-columns: 1fr;
		}

		.story {
			display: none;
		}

		.mobile-brand {
			display: block;
		}
	}
</style>
