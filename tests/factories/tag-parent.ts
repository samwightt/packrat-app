import { Factory } from 'fishery';
import type { NewTagParent } from '#lib/server/db/schema.ts';

export const testTagParentFactory = Factory.define<NewTagParent>(({ sequence }) => ({
	childId: `tag-${sequence}`,
	parentId: 'tag-parent'
}));
