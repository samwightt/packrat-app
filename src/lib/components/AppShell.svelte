<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import Wordmark from './Wordmark.svelte';

	interface NavItem {
		label: string;
		path: string;
		href: string;
	}

	let {
		user,
		currentPath = '/',
		children
	}: {
		user: { name: string; email: string };
		currentPath?: string;
		children: Snippet;
	} = $props();

	const navItems: NavItem[] = [
		{ label: 'Library', path: '/', href: resolve('/(app)') },
		{ label: 'Tags', path: '/tags', href: resolve('/(app)/tags') }
	];

	let initial = $derived(user.name.trim().charAt(0).toUpperCase() || 'P');

	function isActive(path: string) {
		if (path === '/') return currentPath === '/';
		return currentPath === path || currentPath.startsWith(`${path}/`);
	}
</script>

<div class="shell">
	<header>
		<div class="brand-nav">
			<Wordmark />
			<nav class="primary-nav" aria-label="Main">
				{#each navItems as item (item.path)}
					<a
						class="nav-link"
						href={item.href}
						aria-current={isActive(item.path) ? 'page' : undefined}
					>
						{item.label}
					</a>
				{/each}
			</nav>
		</div>

		<div class="account">
			<span class="avatar" aria-hidden="true">{initial}</span>
			<span class="account-copy">
				<strong>{user.name}</strong>
				<small>{user.email}</small>
			</span>
			<form method="post" action={resolve('/signout')}>
				<button class="sign-out" type="submit">Sign out</button>
			</form>
		</div>
	</header>

	<main>
		{@render children()}
	</main>
</div>

<style>
	.shell {
		width: min(1160px, calc(100% - 2.5rem));
		margin: 0 auto;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: 1.4rem 0;
		border-bottom: 1px solid var(--line);
	}

	.brand-nav {
		display: flex;
		align-items: center;
		gap: clamp(1rem, 3vw, 2.25rem);
		min-width: 0;
	}

	.primary-nav {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	.nav-link {
		display: inline-flex;
		align-items: center;
		min-height: 2.2rem;
		padding: 0 0.85rem;
		border-radius: 999px;
		color: var(--ink-soft);
		font-size: 0.85rem;
		font-weight: 700;
		text-decoration: none;
		transition:
			background 160ms ease,
			color 160ms ease;
	}

	.nav-link:hover {
		background: rgba(255, 250, 240, 0.7);
		color: var(--ink);
	}

	.nav-link[aria-current='page'] {
		background: var(--pine);
		color: var(--cream);
	}

	.account {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.avatar {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 50%;
		background: var(--russet);
		color: var(--cream);
		font-family: var(--font-display);
		font-weight: 700;
	}

	.account-copy {
		display: grid;
		gap: 0.08rem;
		line-height: 1.2;
	}

	.account-copy strong {
		font-size: 0.87rem;
	}

	.account-copy small {
		color: var(--ink-soft);
		font-size: 0.75rem;
	}

	.account form {
		margin-left: 0.4rem;
	}

	.sign-out {
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		color: var(--ink-soft);
		font-size: 0.8rem;
		font-weight: 650;
	}

	.sign-out:hover {
		border-color: rgba(29, 36, 31, 0.3);
		color: var(--ink);
	}

	main {
		padding: 3.5rem 0 4rem;
	}

	@media (max-width: 800px) {
		.account-copy {
			display: none;
		}
	}

	@media (max-width: 520px) {
		.shell {
			width: min(100% - 1.5rem, 1160px);
		}

		header {
			gap: 0.75rem;
		}

		.brand-nav {
			gap: 0.65rem;
		}

		.nav-link {
			padding: 0 0.65rem;
			font-size: 0.8rem;
		}

		.avatar {
			display: none;
		}

		.account {
			gap: 0.4rem;
		}

		.sign-out {
			padding: 0.4rem 0.6rem;
		}

		main {
			padding-top: 2.2rem;
		}
	}
</style>
