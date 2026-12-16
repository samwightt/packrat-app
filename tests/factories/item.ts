import { Factory } from 'fishery';
import type { NewItem } from '#lib/server/db/schema.ts';

export const testItemFactory = Factory.define<NewItem>(({ sequence }) => ({
	id: `item-${sequence}`,
	ownerId: 'user-1',
	kind: 'image',
	title: `Item ${sequence}`,
	description: null
}));
