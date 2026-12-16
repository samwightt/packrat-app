<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign in to Packrat</title>
</svelte:head>

<AuthShell
	title="Welcome back."
	intro="Pick up where your curiosity left off."
	alternateText="New to Packrat?"
	alternateHref={resolve('/signup')}
	alternateLabel="Create an account"
>
	<form class="auth-form" method="post" use:enhance>
		<label>
			Email
			<input name="email" type="email" autocomplete="email" required value={form?.email ?? ''} />
		</label>
		<label>
			Password
			<input name="password" type="password" autocomplete="current-password" required />
		</label>
		{#if form?.message}
			<p class="form-error" role="alert">{form.message}</p>
		{/if}
		<button type="submit">Sign in</button>
	</form>
</AuthShell>
