import * as v from 'valibot';

export const libraryPageQuerySchema = v.object({
	cursor: v.optional(
		v.pipe(
			v.string('The page cursor must be a string.'),
			v.minLength(1, 'The page cursor cannot be empty.'),
			v.maxLength(1024, 'The page cursor is too long.')
		)
	)
});
