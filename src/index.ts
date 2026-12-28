export { ConfigModule } from '@/config.module.js'
export {
	type ReadEnvironmentOptions,
	type ReadEnvironmentValues,
	readEnvironment,
} from '@/config.read.js'
export {
	type ConfigSchemaRegistry,
	type ConfigSchemaShape,
	type ConfigValues,
	defineConfigSchema,
} from '@/config.schema.js'
export { ConfigService } from '@/config.service.js'
export type { ConfigModuleOptions } from '@/config.types.js'

export {
	ENV,
	ENV_ALIASES,
	type EnvEntry,
	type EnvName,
	type EnvWhere,
	envSchema,
	inPromotionOrder,
	isCatalogued,
	isStageName,
	ORIGIN_SCHEMA,
	originEnvName,
	RESERVED_STAGE_NAMES,
	STAGE_NAME_MAX_LENGTH,
	STAGE_NAME_PATTERN,
	STAGES,
	type Stage,
	type StageName,
	stageNameSchema,
	streamEnvName,
} from '@/env/index.js'
