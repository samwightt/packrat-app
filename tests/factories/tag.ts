import { Factory } from 'fishery';
import type { NewTag } from '#lib/server/db/schema.ts';

export const testTagFactory = Factory.define<NewTag>(({ sequence }) => ({
	id: `tag-${sequence}`,
	ownerId: 'user-1',
	name: `Tag ${sequence}`,
	slug: `tag-${sequence}`,
	description: null
}));
