import * as v from 'valibot';
import { describe, expect, it } from 'vite-plus/test';
import {
	imageUploadSchema,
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
