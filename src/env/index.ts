// Nest-free: what a process without an application — `drizzle.config.ts`, a
// script — reads the catalogue and the validated environment with.
export {
	type ReadEnvironmentOptions,
	type ReadEnvironmentValues,
	readEnvironment,
} from '@/config.read.js'

export { ENV_ALIASES } from '@/env/env.aliases.js'
export {
	ENV,
	type EnvEntry,
	type EnvName,
	type EnvWhere,
	envSchema,
	inPromotionOrder,
	isStageName,
	RESERVED_STAGE_NAMES,
	STAGE_NAME_MAX_LENGTH,
	STAGE_NAME_PATTERN,
	STAGES,
	type Stage,
	type StageName,
	stageNameSchema,
} from '@/env/env.catalog.js'
export {
	isCatalogued,
	ORIGIN_SCHEMA,
	originEnvName,
} from '@/env/env.origin.js'
export { streamEnvName } from '@/env/env.stream.js'
