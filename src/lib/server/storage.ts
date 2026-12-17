import {
	DeleteObjectCommand,
	GetObjectCommand,
	PutObjectCommand,
	S3Client,
	type S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface StorageConfig {
	endpoint: string;
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
}

interface SignedUrlOptions {
	contentType?: string;
	contentLength?: number;
	expiresInSeconds?: number;
}

function assertKey(key: string): string {
	if (!key.trim()) throw new Error('A storage object key is required');
	return key;
}

export class Storage {
	readonly bucket: string;
	private readonly client: S3Client;

	constructor(config: StorageConfig) {
		this.bucket = config.bucket;
		this.client = new S3Client({
			endpoint: config.endpoint,
			region: config.region,
			forcePathStyle: true,
			credentials: {
				accessKeyId: config.accessKeyId,
				secretAccessKey: config.secretAccessKey
			},
			requestChecksumCalculation: 'WHEN_REQUIRED',
			responseChecksumValidation: 'WHEN_REQUIRED'
		} satisfies S3ClientConfig);
	}

	createUploadUrl(key: string, options: SignedUrlOptions = {}) {
		const signedHeaders = new Set<string>();
		if (options.contentType !== undefined) signedHeaders.add('content-type');
		if (options.contentLength !== undefined) signedHeaders.add('content-length');

		return getSignedUrl(
			this.client,
			new PutObjectCommand({
				Bucket: this.bucket,
				Key: assertKey(key),
				ContentType: options.contentType,
				ContentLength: options.contentLength
			}),
			{
				expiresIn: options.expiresInSeconds ?? 300,
				// Anything signed here must match byte-for-byte when the uploader sends the body,
				// so RustFS rejects a file whose type or size differs from the validated request.
				signableHeaders: signedHeaders
			}
		);
	}

	createDownloadUrl(key: string, options: SignedUrlOptions = {}) {
		return getSignedUrl(
			this.client,
			new GetObjectCommand({
				Bucket: this.bucket,
				Key: assertKey(key)
			}),
			{ expiresIn: options.expiresInSeconds ?? 300 }
		);
	}

	async deleteObject(key: string): Promise<void> {
		await this.client.send(
			new DeleteObjectCommand({
				Bucket: this.bucket,
				Key: assertKey(key)
			})
		);
	}
}
