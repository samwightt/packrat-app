import { Factory } from 'fishery';
import type { NewNote } from '#lib/server/db/schema.ts';

export const testNoteFactory = Factory.define<NewNote>(({ sequence }) => ({
	itemId: `item-${sequence}`,
	bodyText: `Note body ${sequence}`
}));
