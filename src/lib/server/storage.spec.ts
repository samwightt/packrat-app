import {
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
	S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { Storage } from './storage';

vi.mock('@aws-sdk/s3-request-presigner', () => ({
	getSignedUrl: vi.fn()
}));

const signedUrl = 'https://storage.example/signed';
const getSignedUrlMock = vi.mocked(getSignedUrl);
const storage = new Storage({
	endpoint: 'http://127.0.0.1:9000',
	region: 'us-east-1',
	accessKeyId: 'packrat',
	secretAccessKey: 'test-secret',
	bucket: 'packrat'
});

beforeEach(() => {
	getSignedUrlMock.mockReset();
	getSignedUrlMock.mockResolvedValue(signedUrl);
});

describe('createUploadUrl', () => {
	it('signs a PutObject command with the content type and default expiry', async () => {
		await expect(
			storage.createUploadUrl('saves/note.png', { contentType: 'image/png' })
		).resolves.toBe(signedUrl);

		const [client, command, options] = getSignedUrlMock.mock.calls[0]!;
		expect(client).toBeInstanceOf(S3Client);
		expect(command).toBeInstanceOf(PutObjectCommand);
		expect((command as PutObjectCommand).input).toEqual({
			Bucket: 'packrat',
			Key: 'saves/note.png',
			ContentType: 'image/png',
			ContentLength: undefined
		});
		expect(options).toEqual({ expiresIn: 300, signableHeaders: new Set(['content-type']) });
	});

	it('pins both content type and content length so the body must match', async () => {
		await storage.createUploadUrl('users/u1/images/i1/original', {
			contentType: 'image/png',
			contentLength: 2048
		});

		const [, command, options] = getSignedUrlMock.mock.calls[0]!;
		expect((command as PutObjectCommand).input).toEqual({
			Bucket: 'packrat',
			Key: 'users/u1/images/i1/original',
			ContentType: 'image/png',
			ContentLength: 2048
		});
		expect(options?.signableHeaders).toEqual(new Set(['content-type', 'content-length']));
	});

	it('honors a custom expiry', async () => {
		await storage.createUploadUrl('saves/note.png', { expiresInSeconds: 60 });

		expect(getSignedUrlMock.mock.calls[0]?.[2]).toMatchObject({ expiresIn: 60 });
	});
});

describe('createDownloadUrl', () => {
	it('signs a GetObject command and preserves the key', async () => {
		await expect(
			storage.createDownloadUrl('/saves/note.png', { expiresInSeconds: 120 })
		).resolves.toBe(signedUrl);

		const [, command, options] = getSignedUrlMock.mock.calls[0]!;
		expect(command).toBeInstanceOf(GetObjectCommand);
		expect((command as GetObjectCommand).input).toEqual({
			Bucket: 'packrat',
			Key: '/saves/note.png'
		});
		expect(options).toEqual({ expiresIn: 120 });
	});
});

describe('deleteObject', () => {
	it('deletes the object by key', async () => {
		const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({ $metadata: {} } as never);

		try {
			await storage.deleteObject('users/u1/images/i1/original');

			expect(send).toHaveBeenCalledTimes(1);
			const [command] = send.mock.calls[0]!;
			expect(command).toBeInstanceOf(DeleteObjectCommand);
			expect((command as DeleteObjectCommand).input).toEqual({
				Bucket: 'packrat',
				Key: 'users/u1/images/i1/original'
			});
		} finally {
			send.mockRestore();
		}
	});
});

describe('Storage', () => {
	it('rejects an empty object key', async () => {
		expect(() => storage.createUploadUrl('  ')).toThrow('A storage object key is required');
		expect(() => storage.createDownloadUrl('')).toThrow('A storage object key is required');
		await expect(storage.deleteObject('')).rejects.toThrow('A storage object key is required');
	});
});
