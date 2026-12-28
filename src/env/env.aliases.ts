import type { EnvName } from '@/env/env.catalog.js'

/** Old or wrong spellings → the catalog name, so a gate can name the fix. */
export const ENV_ALIASES: Readonly<Record<string, EnvName>> = {
	API_BASE_URL: 'VITE_API_BASE_URL',
	AUTH_SECRET: 'BLUEPRINT_SESSION_SECRET',
	AZURE_TENANT_ID: 'MICROSOFT_TENANT_ID',
	DATA_TRANSFER_E2E_DATABASE_URL: 'E2E_DATABASE_URL',
	EVENTBUS_NAME: 'EVENT_BUS_NAME',
	JWT_SECRET: 'ACCESS_SECRET',
	POSTGRES_URL: 'DATABASE_URL',
	REDIS_HOST: 'REDIS_URL',
	S3_BUCKET: 'BUCKET_NAME',
	STORAGE_BUCKET: 'BUCKET_NAME',
	VITE_API_URL: 'VITE_API_BASE_URL',
}
