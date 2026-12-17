import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { testUserFactory } from '../factories/user';
import { expect, test } from './fixtures';

async function signUp(page: Page) {
	const testUser = testUserFactory.build({ email: `tags-${randomUUID()}@example.com` });

	await page.goto('/signup');
	await page.getByLabel('Name').fill(testUser.name);
	await page.getByLabel('Email').fill(testUser.email);
	await page.getByLabel('Password').fill(testUser.password);
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL('/');
}

async function createTagFromList(page: Page, name: string) {
	await page.goto('/tags');
	await page.getByRole('button', { name: 'New tag' }).click();
	await page.getByLabel('Tag name').fill(name);
	await page.getByRole('button', { name: 'Create tag' }).click();
	await expect(page).toHaveURL(/\/tags\/[^/]+$/);
}

async function addParent(page: Page, name: string) {
	const input = page.getByLabel('Add a parent');
	await input.fill(name);
	await page.getByRole('option', { name, exact: true }).click();
	await page.getByRole('button', { name: 'Add parent' }).click();
}

test('creates, edits, and deletes tags with aliases, parents, and cycle errors', async ({
	page
}) => {
	await signUp(page);

	await expect(page.getByRole('link', { name: 'Tags' })).toBeVisible();
	await page.getByRole('link', { name: 'Tags' }).click();
	await expect(page).toHaveURL('/tags');
	await expect(page.getByRole('heading', { name: 'No tags yet.' })).toBeVisible();

	await createTagFromList(page, 'animal');
	await expect(page.getByRole('heading', { level: 1, name: 'animal' })).toBeVisible();

	await createTagFromList(page, 'cat');
	await expect(page.getByRole('heading', { level: 1, name: 'cat' })).toBeVisible();

	// Add an alias.
	await page.getByLabel('Add an alias').fill('Kittens');
	await page.getByRole('button', { name: 'Add alias' }).click();
	const aliases = page.getByRole('list', { name: 'Aliases' });
	await expect(aliases.getByText('Kittens')).toBeVisible();
	await expect(aliases.getByRole('button', { name: 'Remove alias Kittens' })).toBeVisible();

	// Alias collisions appear inline with a link to the conflicting tag.
	await page.getByLabel('Add an alias').fill('ANIMAL');
	await page.getByRole('button', { name: 'Add alias' }).click();
	const aliasError = page.getByRole('alert');
	await expect(aliasError).toContainText('already used by the tag "animal"');
	const aliasConflictLink = aliasError.getByRole('link', { name: 'Open “animal”' });
	await expect(aliasConflictLink).toHaveAttribute('href', '/tags/animal');

	// Add a parent through the autocomplete and see the link on both sides.
	await addParent(page, 'animal');
	const parents = page.getByRole('list', { name: 'Parents' });
	await expect(parents.getByRole('link', { name: 'animal' })).toHaveAttribute(
		'href',
		'/tags/animal'
	);
	await parents.getByRole('link', { name: 'animal' }).click();
	await expect(page).toHaveURL('/tags/animal');
	const children = page.getByRole('list', { name: 'Child tags' });
	await expect(children.getByRole('link', { name: /cat/ })).toHaveAttribute('href', '/tags/cat');

	// Adding a descendant as a parent reports a friendly cycle error.
	await addParent(page, 'cat');
	const cycleError = page.getByRole('alert');
	await expect(cycleError).toContainText(
		'Adding this parent would create a cycle: animal → cat → animal.'
	);
	await expect(page.getByRole('list', { name: 'Parents' })).toHaveCount(0);

	// Rename collisions link to the conflicting tag; a free name updates the URL slug.
	await children.getByRole('link', { name: /cat/ }).click();
	await expect(page).toHaveURL('/tags/cat');
	await page.getByRole('button', { name: 'Edit name' }).click();
	await page.getByLabel('Tag name').fill('ANIMAL');
	await page.getByRole('button', { name: 'Save name' }).click();
	const renameError = page.getByRole('alert');
	await expect(renameError).toContainText('already used by the tag "animal"');
	await expect(renameError.getByRole('link', { name: 'Open “animal”' })).toHaveAttribute(
		'href',
		'/tags/animal'
	);

	await page.getByLabel('Tag name').fill('Felines');
	await page.getByRole('button', { name: 'Save name' }).click();
	await expect(page).toHaveURL('/tags/felines');
	await expect(page.getByRole('heading', { level: 1, name: 'Felines' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Aliases' }).getByText('Kittens')).toBeVisible();

	// Deleting a parent leaves its child tag in place and removes the parent link.
	await page.getByRole('link', { name: 'animal' }).click();
	await expect(page).toHaveURL('/tags/animal');
	await page.getByRole('button', { name: 'Delete tag' }).click();
	await expect(
		page.getByText('Child tags stay and lose this parent', { exact: false })
	).toBeVisible();
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page).toHaveURL('/tags');
	await expect(page.getByRole('link', { name: 'Felines' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'animal' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Felines' }).click();
	await expect(page).toHaveURL('/tags/felines');
	await expect(page.getByText('No parent tags yet.')).toBeVisible();

	// Delete the remaining tag with confirmation.
	await page.getByRole('button', { name: 'Delete tag' }).click();
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page).toHaveURL('/tags');
	await expect(page.getByRole('link', { name: 'Felines' })).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'No tags yet.' })).toBeVisible();
});

test('filters tags by alias and links create collisions to the existing tag', async ({ page }) => {
	await signUp(page);
	await page.goto('/tags');

	await page.getByRole('button', { name: 'New tag' }).click();
	await page.getByLabel('Tag name').fill('Cats');
	await page.getByRole('button', { name: 'Create tag' }).click();
	await expect(page).toHaveURL('/tags/cats');

	await page.getByLabel('Add an alias').fill('Kittens');
	await page.getByRole('button', { name: 'Add alias' }).click();
	await expect(page.getByRole('list', { name: 'Aliases' }).getByText('Kittens')).toBeVisible();

	await page.goto('/tags');
	await page.getByRole('button', { name: 'New tag' }).click();
	await page.getByLabel('Tag name').fill('Dogs');
	await page.getByRole('button', { name: 'Create tag' }).click();
	await expect(page).toHaveURL('/tags/dogs');

	// Creating a colliding name keeps the form open with an inline error and link.
	await page.goto('/tags');
	await page.getByRole('button', { name: 'New tag' }).click();
	await page.getByLabel('Tag name').fill('cats');
	await page.getByRole('button', { name: 'Create tag' }).click();
	const createError = page.getByRole('alert');
	await expect(createError).toContainText('already used by the tag "Cats"');
	await expect(createError.getByRole('link', { name: 'Open “Cats”' })).toHaveAttribute(
		'href',
		'/tags/cats'
	);
	await page.getByRole('button', { name: 'Cancel' }).click();

	// Filtering matches tag names and aliases as you type.
	const filter = page.getByLabel('Filter tags');
	await filter.fill('kitt');
	await expect(page.getByText('1 of 2')).toBeVisible();
	const tags = page.getByRole('list', { name: 'Tags' });
	await expect(tags.getByRole('link', { name: /Cats/ })).toBeVisible();
	await expect(tags.getByRole('link', { name: /Dogs/ })).toHaveCount(0);

	await filter.fill('birds');
	await expect(page.getByText('No tags match “birds”.')).toBeVisible();
	await page.getByRole('button', { name: 'Clear filter' }).click();
	await expect(tags.getByRole('link', { name: /Cats/ })).toBeVisible();
	await expect(tags.getByRole('link', { name: /Dogs/ })).toBeVisible();
});
