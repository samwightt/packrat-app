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

const extensionContentTypes: Record<string, AllowedImageContentType> = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.gif': 'image/gif',
	'.heic': 'image/heic',
	'.heif': 'image/heif'
};

export function normalizeImageContentType(value: string): string {
	// Drop parameters such as `; charset=binary` and compare case-insensitively.
	return value.split(';')[0]!.trim().toLowerCase();
}

export function isAllowedImageContentType(value: string): value is AllowedImageContentType {
	return allowedTypes.has(normalizeImageContentType(value));
}

/**
 * Works out the image type from the filename when the browser reports no MIME type, as
 * Chrome on Windows does for HEIC/HEIF files picked by extension.
 */
export function inferImageContentType(filename: string): AllowedImageContentType | null {
	const name = filename.trim().toLowerCase();
	const dot = name.lastIndexOf('.');
	if (dot <= 0) return null;
	return extensionContentTypes[name.slice(dot)] ?? null;
}

const UNSUPPORTED_IMAGE_MESSAGE = 'Upload a JPEG, PNG, WebP, GIF, HEIC, or HEIF image.';

const filenameField = v.pipe(
	v.string('A filename is required.'),
	v.transform((value) => value.trim()),
	v.minLength(1, 'A filename is required.'),
	v.maxLength(255, 'Keep the filename under 255 characters.')
);

const byteSizeField = v.pipe(
	v.number('The file size is missing.'),
	v.integer('The file size must be a whole number of bytes.'),
	v.minValue(1, 'The file is empty.'),
	v.maxValue(MAX_IMAGE_BYTES, 'Keep uploads at 50 MB or smaller.')
);

const uploadKeyField = v.pipe(
	v.string('An upload key is required.'),
	v.regex(
		/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
		'The upload key must be a UUID.'
	)
);

const imageMetadataFields = {
	filename: filenameField,
	contentType: v.string('An image type is required.'),
	byteSize: byteSizeField
};

function resolveContentType(input: { filename: string; contentType: string }): string {
	return (
		normalizeImageContentType(input.contentType) || inferImageContentType(input.filename) || ''
	);
}

function withResolvedContentType<TInput extends { filename: string; contentType: string }>(
	schema: v.GenericSchema<TInput, TInput>
) {
	return v.pipe(
		schema,
		v.transform((input) => ({ ...input, contentType: resolveContentType(input) })),
		v.check((input) => isAllowedImageContentType(input.contentType), UNSUPPORTED_IMAGE_MESSAGE)
	);
}

export const imageUploadSchema = withResolvedContentType(v.object(imageMetadataFields));

export const imageUploadRequestSchema = withResolvedContentType(
	v.object({ ...imageMetadataFields, uploadKey: uploadKeyField })
);

export type ImageUploadInput = v.InferOutput<typeof imageUploadSchema>;
export type ImageUploadRequestInput = v.InferOutput<typeof imageUploadRequestSchema>;
