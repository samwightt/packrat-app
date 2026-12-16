<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Create your Packrat account</title>
</svelte:head>

<AuthShell
	title="Make room for what you notice."
	intro="Create a private library for the links, images, and thoughts worth keeping."
	alternateText="Already collecting?"
	alternateHref={resolve('/signin')}
	alternateLabel="Sign in"
>
	<form class="auth-form" method="post" use:enhance>
		<label>
			Name
			<input name="name" type="text" autocomplete="name" required value={form?.name ?? ''} />
		</label>
		<label>
			Email
			<input name="email" type="email" autocomplete="email" required value={form?.email ?? ''} />
		</label>
		<label>
			Password
			<input name="password" type="password" autocomplete="new-password" minlength="8" required />
		</label>
		{#if form?.message}
			<p class="form-error" role="alert">{form.message}</p>
		{/if}
		<button type="submit">Create account</button>
	</form>
</AuthShell>
