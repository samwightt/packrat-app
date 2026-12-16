import { error } from '@sveltejs/kit';
import { PGLITE_TEST_MODE } from '$app/env/private';
import { resetDatabase } from '#lib/server/db/index.ts';

export async function POST() {
	if (!PGLITE_TEST_MODE) error(404, 'Not found');

	await resetDatabase();
	return new Response(null, { status: 204 });
}
