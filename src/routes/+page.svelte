<script lang="ts">
	import { resolve } from '$app/paths';
	import Wordmark from '#lib/components/Wordmark.svelte';
</script>

<svelte:head>
	<title>Packrat — a visual home for what you save</title>
</svelte:head>

<div class="page">
	<header class="nav">
		<Wordmark />
		<nav aria-label="Account">
			<a class="quiet-link" href={resolve('/signin')}>Sign in</a>
			<a class="button small" href={resolve('/signup')}>Create account</a>
		</nav>
	</header>

	<main>
		<section class="hero">
			<div class="hero-copy">
				<p class="eyebrow">A considered place for saved things</p>
				<h1>Keep the good things.<br />Find them when they matter.</h1>
				<p class="lede">
					Packrat turns scattered links, images, and ideas into a visual library you can actually
					revisit. Less pile. More recall.
				</p>
				<div class="actions">
					<a class="button" href={resolve('/signup')}>Start collecting</a>
					<a class="text-link" href={resolve('/signin')}>
						I already have an account
						<span aria-hidden="true">→</span>
					</a>
				</div>
			</div>

			<div class="collection" aria-label="A preview of a visual collection">
				<div class="float-note">Saved for a rainy Sunday</div>
				<article class="card card-one">
					<div class="art art-one" aria-hidden="true">
						<span class="sun"></span>
						<span class="hill hill-back"></span>
						<span class="hill hill-front"></span>
					</div>
					<div class="card-meta">
						<strong>Color in ordinary places</strong>
						<span>Inspiration · 4 min read</span>
					</div>
				</article>

				<article class="card card-two">
					<div class="art art-two" aria-hidden="true">
						<span>Form</span>
						<span>Feeling</span>
						<span>Function</span>
					</div>
					<div class="card-meta">
						<strong>A studio notebook</strong>
						<span>Design · saved yesterday</span>
					</div>
				</article>

				<article class="card card-three">
					<div class="quote" aria-hidden="true">“</div>
					<p>Good collections are made by noticing, then noticing again.</p>
					<span>Note · Weeknotes</span>
				</article>

				<div class="paper-scrap" aria-hidden="true">
					<span>olive</span>
					<span>apricot</span>
					<span>rain</span>
				</div>
			</div>
		</section>

		<section class="principles" aria-label="How Packrat works">
			<div>
				<span>01</span>
				<h2>Capture without ceremony</h2>
				<p>Save a link, image, or half-formed thought before the moment passes.</p>
			</div>
			<div>
				<span>02</span>
				<h2>Arrange by instinct</h2>
				<p>Your library should look like your interests, not a spreadsheet.</p>
			</div>
			<div>
				<span>03</span>
				<h2>Return to what matters</h2>
				<p>Search, tags, and context help the right thing surface at the right time.</p>
			</div>
		</section>
	</main>

	<footer>
		<span>Packrat</span>
		<p>Private by default. Built for keeping.</p>
	</footer>
</div>

<style>
	.page {
		width: min(1180px, calc(100% - 2.5rem));
		margin: 0 auto;
	}

	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1.6rem 0;
	}

	nav {
		display: flex;
		align-items: center;
		gap: 1.25rem;
	}

	.quiet-link,
	.text-link {
		color: var(--ink);
		font-size: 0.95rem;
		font-weight: 600;
		text-decoration: none;
	}

	.quiet-link:hover,
	.text-link:hover {
		color: var(--russet-dark);
	}

	.button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 3.25rem;
		padding: 0 1.4rem;
		border: 1px solid var(--ink);
		border-radius: 999px;
		background: var(--ink);
		box-shadow: 0 7px 0 rgba(29, 36, 31, 0.11);
		color: var(--cream);
		font-weight: 700;
		text-decoration: none;
		transition:
			transform 160ms ease,
			background 160ms ease,
			box-shadow 160ms ease;
	}

	.button:hover {
		background: var(--pine);
		transform: translateY(-2px);
		box-shadow: 0 9px 0 rgba(29, 36, 31, 0.11);
	}

	.button.small {
		min-height: 2.6rem;
		padding: 0 1.1rem;
		font-size: 0.9rem;
	}

	.hero {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.02fr);
		align-items: center;
		gap: clamp(2.5rem, 6vw, 6rem);
		min-height: 650px;
		padding: 3rem 0 5.5rem;
	}

	.eyebrow {
		display: inline-flex;
		margin: 0 0 1.2rem;
		padding: 0.45rem 0.8rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: rgba(255, 250, 240, 0.55);
		color: var(--pine);
		font-size: 0.76rem;
		font-weight: 800;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(3.2rem, 6vw, 5.6rem);
		font-weight: 600;
		letter-spacing: -0.055em;
		line-height: 0.98;
	}

	.lede {
		max-width: 34rem;
		margin: 1.7rem 0 0;
		color: var(--ink-soft);
		font-size: clamp(1.05rem, 1.6vw, 1.22rem);
		line-height: 1.65;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		flex-wrap: wrap;
		margin-top: 2.2rem;
	}

	.text-link {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
	}

	.collection {
		position: relative;
		min-height: 570px;
	}

	.collection::before {
		position: absolute;
		inset: 9% 2% 6% 8%;
		border: 1px dashed rgba(29, 36, 31, 0.2);
		border-radius: 46% 54% 49% 51% / 51% 41% 59% 49%;
		content: '';
		transform: rotate(5deg);
	}

	.card {
		position: absolute;
		overflow: hidden;
		border: 1px solid rgba(29, 36, 31, 0.16);
		border-radius: var(--radius-md);
		background: var(--cream);
		box-shadow: var(--shadow);
	}

	.card-one {
		top: 2%;
		left: 7%;
		width: 54%;
		transform: rotate(-5deg);
	}

	.card-two {
		top: 28%;
		right: 0;
		width: 49%;
		transform: rotate(5deg);
	}

	.card-three {
		bottom: 1%;
		left: 1%;
		width: 45%;
		padding: 1.2rem 1.25rem 1rem;
		background: var(--pine);
		color: var(--cream);
		transform: rotate(3deg);
	}

	.card-meta {
		display: grid;
		gap: 0.28rem;
		padding: 0.9rem 0.95rem 1rem;
	}

	.card-meta strong {
		font-family: var(--font-display);
		font-size: 1.02rem;
		line-height: 1.2;
	}

	.card-meta span,
	.card-three span {
		color: var(--ink-soft);
		font-size: 0.7rem;
		font-weight: 650;
		letter-spacing: 0.03em;
	}

	.art {
		aspect-ratio: 1.35;
	}

	.art-one {
		position: relative;
		overflow: hidden;
		background: #e9d4b5;
	}

	.sun {
		position: absolute;
		top: 18%;
		right: 18%;
		width: 24%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: #f6b653;
	}

	.hill {
		position: absolute;
		border-radius: 50% 50% 0 0;
	}

	.hill-back {
		right: -10%;
		bottom: -30%;
		width: 90%;
		height: 80%;
		background: #a8b29a;
	}

	.hill-front {
		left: -20%;
		bottom: -36%;
		width: 100%;
		height: 82%;
		background: #4f6b5c;
	}

	.art-two {
		display: grid;
		grid-template-columns: 0.8fr 1.2fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		background: var(--ink);
	}

	.art-two span {
		display: grid;
		place-items: center;
		background: #f0b66d;
		color: var(--ink);
		font-family: var(--font-display);
		font-size: 0.8rem;
	}

	.art-two span:first-child {
		grid-row: 1 / 3;
		background: #d96847;
		color: var(--cream);
		writing-mode: vertical-rl;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}

	.art-two span:last-child {
		background: #eddfc7;
	}

	.quote {
		height: 1.7rem;
		font-family: var(--font-display);
		font-size: 3.5rem;
		line-height: 1;
		opacity: 0.6;
	}

	.card-three p {
		margin: 0.25rem 0 1.2rem;
		font-family: var(--font-display);
		font-size: 1.35rem;
		line-height: 1.25;
	}

	.card-three span {
		color: rgba(255, 250, 240, 0.68);
	}

	.float-note {
		position: absolute;
		z-index: 2;
		top: 48%;
		left: 36%;
		padding: 0.55rem 0.8rem;
		border: 1px solid rgba(29, 36, 31, 0.14);
		border-radius: 0.4rem;
		background: #f8dd79;
		box-shadow: 0 8px 24px rgba(67, 48, 25, 0.15);
		font-family: var(--font-display);
		font-size: 0.78rem;
		font-style: italic;
		transform: rotate(-7deg);
	}

	.paper-scrap {
		position: absolute;
		right: 2%;
		bottom: 15%;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.7rem 0.9rem;
		border: 1px solid var(--line);
		border-radius: 0.35rem;
		background: #fffdf6;
		box-shadow: 0 12px 30px rgba(67, 48, 25, 0.13);
		color: var(--ink-soft);
		font-family: var(--font-display);
		font-size: 0.73rem;
		font-style: italic;
		transform: rotate(7deg);
	}

	.principles {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 2rem;
		padding: 3rem 0 4rem;
		border-top: 1px solid var(--line);
	}

	.principles > div {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: 0.8rem;
	}

	.principles span {
		color: var(--russet);
		font-size: 0.72rem;
		font-weight: 800;
		letter-spacing: 0.08em;
	}

	.principles h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.38rem;
		letter-spacing: -0.02em;
	}

	.principles p {
		grid-column: 2;
		margin: 0.5rem 0 0;
		color: var(--ink-soft);
		font-size: 0.93rem;
		line-height: 1.6;
	}

	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1.5rem 0 2.2rem;
		border-top: 1px solid var(--line);
		color: var(--ink-soft);
		font-size: 0.82rem;
	}

	footer span {
		color: var(--ink);
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 700;
	}

	footer p {
		margin: 0;
	}

	@media (max-width: 900px) {
		.hero {
			grid-template-columns: 1fr;
			padding-top: 2rem;
		}

		.collection {
			width: min(580px, 100%);
			margin: 0 auto;
		}

		.principles {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 560px) {
		.page {
			width: min(100% - 1.5rem, 1180px);
		}

		.nav {
			padding: 1rem 0;
		}

		.quiet-link {
			display: none;
		}

		.hero {
			min-height: 0;
			padding: 2rem 0 3rem;
		}

		h1 {
			font-size: clamp(2.75rem, 14vw, 4rem);
		}

		.collection {
			min-height: 430px;
		}

		.card-one {
			left: 2%;
			width: 61%;
		}

		.card-two {
			width: 56%;
		}

		.card-three {
			width: 53%;
		}

		.float-note {
			left: 30%;
			font-size: 0.68rem;
		}

		.paper-scrap {
			display: none;
		}

		footer {
			gap: 1rem;
		}
	}
</style>
