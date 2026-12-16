import { Factory } from 'fishery';

export interface TestUser {
	name: string;
	email: string;
	password: string;
}

export const testUserFactory = Factory.define<TestUser>(({ sequence }) => ({
	name: `Collector ${sequence}`,
	email: `collector-${sequence}@example.com`,
	password: 'a-quiet-place-to-keep-things'
}));
