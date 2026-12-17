import * as v from 'valibot';

const s3EventRecordSchema = v.object({
	eventName: v.string('A storage event name is required.'),
	s3: v.object({
		bucket: v.object({
			name: v.string('A bucket name is required.')
		}),
		object: v.object({
			key: v.string('An object key is required.')
		})
	})
});

export const s3EventNotificationSchema = v.object({
	Records: v.array(s3EventRecordSchema, 'Storage events must include a Records array.')
});

export type S3EventNotification = v.InferOutput<typeof s3EventNotificationSchema>;
