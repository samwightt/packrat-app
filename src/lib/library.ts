export type LibraryImageStatus = 'pending' | 'processing' | 'ready' | 'failed';

export interface LibraryItem {
	id: string;
	kind: 'image' | 'note';
	title: string | null;
	createdAt: string;
	imageStatus: LibraryImageStatus | null;
}

export interface LibraryPage {
	items: LibraryItem[];
	nextCursor: string | null;
}
