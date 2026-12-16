import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { createTestDatabase } from './pglite';
import { user } from './schema';

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

describe('PGlite database foundation', () => {
	it('applies the committed migrations and round-trips an auth user', async () => {
		const testDb = await createTestDatabase();
		close = testDb.close;

		await testDb.db.insert(user).values({
			id: 'user-1',
			name: 'Ada Collector',
			email: 'ada@example.com'
		});

		const stored = await testDb.db.select().from(user).where(eq(user.id, 'user-1'));

		expect(stored).toHaveLength(1);
		expect(stored[0]?.email).toBe('ada@example.com');
	});
});
