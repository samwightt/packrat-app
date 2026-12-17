import { configureImageUploadNotifications } from '../src/lib/server/rustfs-notifications.ts';

function required(name: string): string {
	const value = process.env[name]?.trim();
	if (!value) throw new Error(`${name} is required to configure RustFS bucket notifications`);
	return value;
}

await configureImageUploadNotifications({
	endpoint: process.env.RUSTFS_ENDPOINT?.trim() || 'http://127.0.0.1:9000',
	region: process.env.RUSTFS_REGION?.trim() || 'us-east-1',
	accessKeyId: required('RUSTFS_ACCESS_KEY_ID'),
	secretAccessKey: required('RUSTFS_SECRET_ACCESS_KEY'),
	bucket: process.env.RUSTFS_BUCKET?.trim() || 'packrat'
});

console.log('RustFS bucket notifications are set to deliver users/ uploads to the app webhook.');
