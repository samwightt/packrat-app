export interface TagListItem {
	id: string;
	name: string;
	slug: string;
	description: string | null;
	aliases: { id: string; name: string }[];
}

export interface TagLink {
	id: string;
	name: string;
	slug: string;
}

export interface TagSuggestion {
	tag: TagLink;
	matchedName: string;
	kind: 'name' | 'alias';
}
