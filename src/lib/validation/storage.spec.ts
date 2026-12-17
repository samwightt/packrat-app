import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import { s3EventNotificationSchema } from './storage';

describe('s3EventNotificationSchema', () => {
	it('accepts a RustFS notification envelope with multiple records', () => {
		const parsed = v.safeParse(s3EventNotificationSchema, {
			EventName: 's3:ObjectCreated:Put',
			Records: [
				{
					eventName: 's3:ObjectCreated:Put',
					s3: {
						bucket: { name: 'packrat' },
						object: { key: 'users%2Fowner-1%2Fimages%2Fitem-1%2Foriginal' }
					}
				},
				{
					eventName: 's3:ObjectCreated:CompleteMultipartUpload',
					s3: {
						bucket: { name: 'packrat' },
						object: { key: 'users%2Fowner-2%2Fimages%2Fitem-2%2Foriginal' }
					}
				}
			]
		});

		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.output.Records).toHaveLength(2);
			expect(parsed.output.Records[0]?.s3.object.key).toBe(
				'users%2Fowner-1%2Fimages%2Fitem-1%2Foriginal'
			);
		}
	});

	it('rejects a payload without records or with an incomplete record', () => {
		expect(
			v.safeParse(s3EventNotificationSchema, { EventName: 's3:ObjectCreated:Put' }).success
		).toBe(false);
		expect(
			v.safeParse(s3EventNotificationSchema, {
				Records: [{ eventName: 's3:ObjectCreated:Put', s3: {} }]
			}).success
		).toBe(false);
	});
});
