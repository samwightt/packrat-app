import { Factory } from 'fishery';
import type { NewImage } from '#lib/server/db/schema.ts';

export const testImageFactory = Factory.define<NewImage>(({ sequence }) => ({
	itemId: `item-${sequence}`,
	originalKey: `users/user-1/images/item-${sequence}/original`,
	originalFilename: `image-${sequence}.png`,
	contentType: 'image/png',
	byteSize: 1024,
	uploadKey: `upload-key-${sequence}`,
	status: 'pending',
	error: null
}));
