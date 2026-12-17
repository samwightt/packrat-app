import { Factory } from 'fishery';
import type { NewTagAlias } from '#lib/server/db/schema.ts';

export const testTagAliasFactory = Factory.define<NewTagAlias>(({ sequence }) => ({
	id: `alias-${sequence}`,
	tagId: 'tag-1',
	name: `Alias ${sequence}`
}));
