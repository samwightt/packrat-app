import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import {
	imageUploadRequestSchema,
	imageUploadSchema,
	inferImageContentType,
	isAllowedImageContentType,
	MAX_IMAGE_BYTES,
	normalizeImageContentType
} from './images';

describe('normalizeImageContentType', () => {
	it('trims, lowercases, and drops parameters', () => {
		expect(normalizeImageContentType('  IMAGE/HEIC ; charset=binary ')).toBe('image/heic');
	});
});

describe('isAllowedImageContentType', () => {
	it('accepts the supported image types regardless of case', () => {
		expect(isAllowedImageContentType('image/jpeg')).toBe(true);
		expect(isAllowedImageContentType('Image/PNG')).toBe(true);
		expect(isAllowedImageContentType('image/heif')).toBe(true);
	});

	it('rejects everything else', () => {
		expect(isAllowedImageContentType('image/svg+xml')).toBe(false);
		expect(isAllowedImageContentType('application/pdf')).toBe(false);
		expect(isAllowedImageContentType('')).toBe(false);
	});
});

describe('inferImageContentType', () => {
	it('maps supported extensions case-insensitively', () => {
		expect(inferImageContentType('beach.HEIC')).toBe('image/heic');
		expect(inferImageContentType('photo.jpeg')).toBe('image/jpeg');
		expect(inferImageContentType('scan.HEIF')).toBe('image/heif');
	});

	it('returns null for unknown extensions and names without one', () => {
		expect(inferImageContentType('notes.txt')).toBeNull();
		expect(inferImageContentType('README')).toBeNull();
		expect(inferImageContentType('.png')).toBeNull();
	});
});

describe('imageUploadSchema', () => {
	const valid = {
		filename: 'harbour.png',
		contentType: 'image/png',
		byteSize: 1024
	};

	it('normalizes a valid upload', () => {
		expect(
			v.parse(imageUploadSchema, {
				filename: '  harbour.png  ',
				contentType: ' IMAGE/PNG ',
				byteSize: MAX_IMAGE_BYTES
			})
		).toEqual({ filename: 'harbour.png', contentType: 'image/png', byteSize: MAX_IMAGE_BYTES });
	});

	it('rejects an empty or oversized filename', () => {
		expect(v.safeParse(imageUploadSchema, { ...valid, filename: '   ' }).success).toBe(false);
		expect(v.safeParse(imageUploadSchema, { ...valid, filename: 'a'.repeat(256) }).success).toBe(
			false
		);
	});

	it('infers the type from the filename when the browser reports none', () => {
		expect(
			v.parse(imageUploadSchema, { filename: '  beach.HEIC ', contentType: '', byteSize: 10 })
		).toEqual({ filename: 'beach.HEIC', contentType: 'image/heic', byteSize: 10 });
	});

	it('does not fall back to the extension when a different type is declared', () => {
		expect(
			v.safeParse(imageUploadSchema, {
				...valid,
				filename: 'beach.heic',
				contentType: 'application/pdf'
			}).success
		).toBe(false);
	});

	it('rejects unsupported types with a readable message', () => {
		const result = v.safeParse(imageUploadSchema, { ...valid, contentType: 'image/svg+xml' });

		expect(result.success).toBe(false);
		expect(result.issues?.[0]?.message).toContain('JPEG, PNG, WebP, GIF, HEIC, or HEIF');
	});

	it('rejects empty, fractional, and oversized byte sizes', () => {
		expect(v.safeParse(imageUploadSchema, { ...valid, byteSize: 0 }).success).toBe(false);
		expect(v.safeParse(imageUploadSchema, { ...valid, byteSize: 1.5 }).success).toBe(false);
		expect(
			v.safeParse(imageUploadSchema, { ...valid, byteSize: MAX_IMAGE_BYTES + 1 }).success
		).toBe(false);
	});
});

describe('imageUploadRequestSchema', () => {
	const request = {
		filename: 'harbour.png',
		contentType: 'image/png',
		byteSize: 1024,
		uploadKey: '11111111-1111-4111-8111-111111111111'
	};

	it('normalizes metadata and keeps the upload key', () => {
		expect(
			v.parse(imageUploadRequestSchema, {
				...request,
				filename: '  harbour.png ',
				contentType: ''
			})
		).toEqual({
			filename: 'harbour.png',
			contentType: 'image/png',
			byteSize: 1024,
			uploadKey: request.uploadKey
		});
	});

	it('requires the upload key to be a UUID', () => {
		const result = v.safeParse(imageUploadRequestSchema, { ...request, uploadKey: 'not-a-key' });

		expect(result.success).toBe(false);
		expect(result.issues?.[0]?.message).toBe('The upload key must be a UUID.');
	});
});
