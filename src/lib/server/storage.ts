import {
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
	type S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
	RUSTFS_ACCESS_KEY_ID,
	RUSTFS_BUCKET,
	RUSTFS_ENDPOINT,
	RUSTFS_REGION,
	RUSTFS_SECRET_ACCESS_KEY
} from '$app/env/private';

export interface StorageConfig {
	endpoint: string;
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
}

interface SignedUrlOptions {
	contentType?: string;
	expiresInSeconds?: number;
}

function requireValue(value: string | undefined, name: string): string {
	if (!value) throw new Error(`${name} is not configured`);
	return value;
}

function assertKey(key: string): string {
	const trimmed = key.trim().replace(/^\/+/, '');
	if (!trimmed) throw new Error('A storage object key is required');
	return trimmed;
}

export function resolveStorageConfig(): StorageConfig {
	return {
		endpoint: requireValue(RUSTFS_ENDPOINT, 'RUSTFS_ENDPOINT'),
		region: RUSTFS_REGION,
		accessKeyId: requireValue(RUSTFS_ACCESS_KEY_ID, 'RUSTFS_ACCESS_KEY_ID'),
		secretAccessKey: requireValue(RUSTFS_SECRET_ACCESS_KEY, 'RUSTFS_SECRET_ACCESS_KEY'),
		bucket: requireValue(RUSTFS_BUCKET, 'RUSTFS_BUCKET')
	};
}

export function createStorage(config: StorageConfig) {
	const clientConfig: S3ClientConfig = {
		endpoint: config.endpoint,
		region: config.region,
		forcePathStyle: true,
		credentials: {
			accessKeyId: config.accessKeyId,
			secretAccessKey: config.secretAccessKey
		},
		requestChecksumCalculation: 'WHEN_REQUIRED',
		responseChecksumValidation: 'WHEN_REQUIRED'
	};

	const client = new S3Client(clientConfig);

	return {
		bucket: config.bucket,
		createUploadUrl(key: string, options: SignedUrlOptions = {}) {
			return getSignedUrl(
				client,
				new PutObjectCommand({
					Bucket: config.bucket,
					Key: assertKey(key),
					ContentType: options.contentType
				}),
				{ expiresIn: options.expiresInSeconds ?? 300 }
			);
		},
		createDownloadUrl(key: string, options: SignedUrlOptions = {}) {
			return getSignedUrl(
				client,
				new GetObjectCommand({
					Bucket: config.bucket,
					Key: assertKey(key)
				}),
				{ expiresIn: options.expiresInSeconds ?? 300 }
			);
		}
	};
}
