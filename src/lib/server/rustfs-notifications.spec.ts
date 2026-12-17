import { PutBucketNotificationConfigurationCommand, S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vite-plus/test';
import {
	configureImageUploadNotifications,
	imageUploadNotificationConfiguration
} from './rustfs-notifications';

describe('imageUploadNotificationConfiguration', () => {
	it('watches created objects under users/ and targets the primary webhook', () => {
		expect(imageUploadNotificationConfiguration('us-east-1')).toEqual({
			QueueConfigurations: [
				{
					Id: 'packrat-image-uploads',
					QueueArn: 'arn:rustfs:sqs:us-east-1:primary:webhook',
					Events: ['s3:ObjectCreated:*'],
					Filter: { Key: { FilterRules: [{ Name: 'prefix', Value: 'users/' }] } }
				}
			]
		});
	});
});

describe('configureImageUploadNotifications', () => {
	it('replaces the bucket notification configuration through RustFS', async () => {
		const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({ $metadata: {} } as never);

		try {
			await configureImageUploadNotifications({
				endpoint: 'http://127.0.0.1:9000',
				region: 'us-east-1',
				accessKeyId: 'packrat',
				secretAccessKey: 'test-secret',
				bucket: 'packrat'
			});

			expect(send).toHaveBeenCalledTimes(1);
			const [command] = send.mock.calls[0]!;
			expect(command).toBeInstanceOf(PutBucketNotificationConfigurationCommand);
			expect((command as PutBucketNotificationConfigurationCommand).input).toEqual({
				Bucket: 'packrat',
				NotificationConfiguration: imageUploadNotificationConfiguration('us-east-1')
			});
		} finally {
			send.mockRestore();
		}
	});
});
