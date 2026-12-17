import {
	RUSTFS_ACCESS_KEY_ID,
	RUSTFS_BUCKET,
	RUSTFS_ENDPOINT,
	RUSTFS_REGION,
	RUSTFS_SECRET_ACCESS_KEY
} from '$app/env/private';
import type { StorageConfig } from './storage';

export function resolveStorageConfig(): StorageConfig {
	return {
		endpoint: RUSTFS_ENDPOINT,
		region: RUSTFS_REGION,
		accessKeyId: RUSTFS_ACCESS_KEY_ID,
		secretAccessKey: RUSTFS_SECRET_ACCESS_KEY,
		bucket: RUSTFS_BUCKET
	};
}
