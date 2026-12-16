import { describe, expect, it } from 'vite-plus/test';
import { createStorage } from './storage';

const storage = createStorage({
	endpoint: 'http://127.0.0.1:9000',
	region: 'us-east-1',
	accessKeyId: 'packrat',
	secretAccessKey: 'test-secret',
	bucket: 'packrat'
});

describe('RustFS storage foundation', () => {
	it('creates a path-style presigned upload URL for an object key', async () => {
		const url = new URL(
			await storage.createUploadUrl('/saves/note.png', { contentType: 'image/png' })
		);

		expect(url.origin).toBe('http://127.0.0.1:9000');
		expect(url.pathname).toBe('/packrat/saves/note.png');
		expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
		expect(url.searchParams.has('X-Amz-Signature')).toBe(true);
	});

	it('rejects an empty object key', () => {
		expect(() => storage.createDownloadUrl('  ')).toThrow('A storage object key is required');
	});
});
