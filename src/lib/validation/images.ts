import * as v from 'valibot';

export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

export const ALLOWED_IMAGE_CONTENT_TYPES = [
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/gif',
	'image/heic',
	'image/heif'
] as const;

export type AllowedImageContentType = (typeof ALLOWED_IMAGE_CONTENT_TYPES)[number];

// MIME types cover most file pickers; the extensions keep HEIC/HEIF selectable where the OS
// does not map them to a MIME type.
export const IMAGE_FILE_ACCEPT = [...ALLOWED_IMAGE_CONTENT_TYPES, '.heic', '.heif'].join(',');

const allowedTypes = new Set<string>(ALLOWED_IMAGE_CONTENT_TYPES);

export function normalizeImageContentType(value: string): string {
	// Drop parameters such as `; charset=binary` and compare case-insensitively.
	return value.split(';')[0]!.trim().toLowerCase();
}

export function isAllowedImageContentType(value: string): value is AllowedImageContentType {
	return allowedTypes.has(normalizeImageContentType(value));
}

export const imageUploadSchema = v.object({
	filename: v.pipe(
		v.string('A filename is required.'),
		v.transform((value) => value.trim()),
		v.minLength(1, 'A filename is required.'),
		v.maxLength(255, 'Keep the filename under 255 characters.')
	),
	contentType: v.pipe(
		v.string('An image type is required.'),
		v.transform(normalizeImageContentType),
		v.check(
			(value) => isAllowedImageContentType(value),
			'Upload a JPEG, PNG, WebP, GIF, HEIC, or HEIF image.'
		)
	),
	byteSize: v.pipe(
		v.number('The file size is missing.'),
		v.integer('The file size must be a whole number of bytes.'),
		v.minValue(1, 'The file is empty.'),
		v.maxValue(MAX_IMAGE_BYTES, 'Keep uploads at 50 MB or smaller.')
	)
});

export type ImageUploadInput = v.InferOutput<typeof imageUploadSchema>;
