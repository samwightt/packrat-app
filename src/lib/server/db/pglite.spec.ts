import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { testUserFactory } from '../../../../tests/factories/user';
import { createDatabase } from './factory';
import { user } from './schema';

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

describe('PGlite database foundation', () => {
	it('applies the committed migrations and round-trips an auth user', async () => {
		const connection = await createDatabase({ driver: 'pglite' });
		close = connection.close;
		const testUser = testUserFactory.build();

		await connection.db.insert(user).values({
			id: 'user-1',
			name: testUser.name,
			email: testUser.email
		});

		const stored = await connection.db.select().from(user).where(eq(user.id, 'user-1'));

		expect(stored).toHaveLength(1);
		expect(stored[0]?.email).toBe(testUser.email);
	});
});
