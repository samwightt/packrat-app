import {
	PutBucketNotificationConfigurationCommand,
	S3Client,
	type PutBucketNotificationConfigurationCommandInput
} from '@aws-sdk/client-s3';

export interface BucketNotificationConfig extends StorageClientConfig {
	bucket: string;
}

interface StorageClientConfig {
	endpoint: string;
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
}

export type NotificationConfiguration =
	PutBucketNotificationConfigurationCommandInput['NotificationConfiguration'];

export function imageUploadNotificationConfiguration(region: string): NotificationConfiguration {
	return {
		QueueConfigurations: [
			{
				Id: 'packrat-image-uploads',
				QueueArn: `arn:rustfs:sqs:${region}:primary:webhook`,
				Events: ['s3:ObjectCreated:*'],
				Filter: {
					Key: {
						FilterRules: [{ Name: 'prefix', Value: 'users/' }]
					}
				}
			}
		]
	};
}

export async function configureImageUploadNotifications(
	config: BucketNotificationConfig
): Promise<void> {
	const client = new S3Client({
		endpoint: config.endpoint,
		region: config.region,
		forcePathStyle: true,
		credentials: {
			accessKeyId: config.accessKeyId,
			secretAccessKey: config.secretAccessKey
		},
		requestChecksumCalculation: 'WHEN_REQUIRED',
		responseChecksumValidation: 'WHEN_REQUIRED'
	});

	try {
		await client.send(
			new PutBucketNotificationConfigurationCommand({
				Bucket: config.bucket,
				NotificationConfiguration: imageUploadNotificationConfiguration(config.region)
			})
		);
	} finally {
		client.destroy();
	}
}
