import { type ZodType, z } from 'zod'

/** Where a variable is read: the app, the deploy step, a developer machine or the runtime itself. */
export type EnvWhere =
	| 'api'
	| 'workers'
	| 'site'
	| 'blueprint'
	| 'deploy'
	| 'local'
	| 'runtime'

export type EnvEntry = {
	/** The package that reads it, or `project`, `infra`, `pipeline`, `aws`. */
	owner: string
	/** Stored as an SSM SecureString when true. */
	secret: boolean
	where: readonly EnvWhere[]
	/** One line. */
	description: string
	/** The validator a project's config schema uses for it. */
	schema: ZodType
}

/**
 * The deploy stages of a project that names none, in promotion order: `dev`
 * and `stg` hold test data only, `prd` holds the customers. A project may
 * name others (`qa`) in `infra/infra.ts` — see {@link inPromotionOrder}.
 */
export const STAGES = [
	'dev',
	'stg',
	'prd',
] as const

/**
 * The longest stage name: a stage leads every resource name
 * (`<stage>-<project>-…`), and with a 16-character project this keeps at
 * least 12 characters of a handler's name readable under AWS's 64.
 */
export const STAGE_NAME_MAX_LENGTH = 12

/**
 * What a stage is spelled with: a lowercase letter, then lowercase letters
 * and digits. No `-`: the stage is the first segment of
 * `<stage>-<project>-…`, so with a hyphen `joao-x` + `acme` and `joao` +
 * `x-acme` would name the same resources, and a deploy role scoped to
 * `dev-acme-*` would reach a stage `dev-acme…`.
 */
export const STAGE_NAME_PATTERN = /^[a-z][a-z0-9]*$/

/**
 * Names that read as a deploy stage without being spelled as one. A guard
 * that compares `STAGE` to `'prd'` must not be passed by `prod`.
 */
export const RESERVED_STAGE_NAMES: readonly string[] = [
	'development',
	'prod',
	'production',
	'staging',
]

/**
 * What `STAGE` holds: a stage the project deploys (`dev`, `prd`, its own
 * `qa`) or a developer's (`joao`, the stage `nestjs-events dev` runs the
 * workers in) — at most {@link STAGE_NAME_MAX_LENGTH} lowercase letters and
 * digits, starting with a letter.
 */
export type StageName = string

/** One stage a project deploys: `@turystack/infra` provisions it, the pipeline deploys it. */
export type Stage = StageName

/** The validator of a stage name, `STAGE`'s schema. */
export const stageNameSchema = z
	.string()
	.max(STAGE_NAME_MAX_LENGTH, {
		message: `a stage is at most ${STAGE_NAME_MAX_LENGTH} characters`,
	})
	.regex(STAGE_NAME_PATTERN, {
		message:
			'a stage is lowercase letters and digits, starting with a letter — no -',
	})
	.refine((value) => !RESERVED_STAGE_NAMES.includes(value), {
		message: `spell it ${STAGES.join(', ')}`,
	})

/** Whether `value` is a stage name `STAGE` accepts. */
export function isStageName(value: unknown): value is StageName {
	return stageNameSchema.safeParse(value).success
}

/**
 * The stages in the order a change travels through them: `dev`, the
 * project's own in the order it wrote them, `stg`, `prd`.
 */
export function inPromotionOrder(stages: readonly Stage[]): Stage[] {
	const position = (stage: Stage) =>
		stage === 'dev' ? 0 : stage === 'stg' ? 2 : stage === 'prd' ? 3 : 1

	return [
		...stages,
	].sort((left, right) => position(left) - position(right))
}

/** A required value: `KEY=` (empty) is missing, not a value. */
const requiredString = () => z.string().min(1)

/**
 * An optional value. `KEY=` copied from `.env.example` reads as `''`; it means
 * "not set", so it parses as `undefined` instead of failing the inner rule.
 */
const optional = <T extends ZodType>(schema: T) =>
	z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

/** A Postgres connection string: `postgres://` or `postgresql://`. */
const postgresUrl = () =>
	z
		.string()
		.url()
		.regex(
			/^postgres(?:ql)?:\/\//,
			'must start with postgres:// or postgresql://',
		)

/** A Redis connection string: `redis://`, or `rediss://` over TLS. */
const redisUrl = () =>
	z
		.string()
		.url()
		.regex(/^rediss?:\/\//, 'must start with redis:// or rediss://')

/** A TCP port. */
const port = () => z.coerce.number().int().min(1).max(65535)

/**
 * The one spelling of every environment variable a turystack project reads.
 * Libraries, CLI templates and infra all spell names from here; the
 * `env-names` gate fails on any name outside it. `<AUDIENCE>_ORIGIN` and
 * `STREAM_<TABLE>` are patterns, not entries — see `originEnvName`,
 * `streamEnvName` and `isCatalogued`.
 */
export const ENV = {
	ACCESS_SECRET: {
		description: 'Signs and verifies the access tokens the API issues.',
		owner: '@turystack/nestjs-access',
		schema: z.string().min(32),
		secret: true,
		where: [
			'api',
		],
	},
	ANTHROPIC_API_KEY: {
		description:
			'Anthropic API key of the content translator (TRANSLATION_PROVIDER=anthropic).',
		owner: '@turystack/nestjs-database',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'workers',
		],
	},
	API_URL: {
		description: 'Public base URL of the deployed API.',
		owner: 'infra',
		schema: z.string().url(),
		secret: false,
		where: [
			'deploy',
		],
	},
	APNS_BUNDLE_IDS: {
		description:
			'Bundle id of each iOS app pushes are sent to (the apns-topic), by audience and comma-separated (member=com.acme.member,management=com.acme.management); APNs is used when this, APNS_KEY_ID, APNS_TEAM_ID and APNS_PRIVATE_KEY are all set.',
		owner: '@turystack/nestjs-notifications',
		schema: z
			.string()
			.trim()
			.optional()
			.transform((value) =>
				value
					? Object.fromEntries(
							value.split(',').map((entry) => {
								const [audience = '', ...bundleId] = entry.split('=')
								return [
									audience.trim(),
									bundleId.join('=').trim(),
								]
							}),
						)
					: undefined,
			)
			.pipe(
				z
					.record(
						z.string().regex(/^[a-z][a-z0-9-]*$/),
						z.string().regex(/^[A-Za-z0-9.-]+$/),
					)
					.optional(),
			),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	APNS_ENVIRONMENT: {
		description:
			'APNs environment pushes go to: production (default when unset) or sandbox, for development builds.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(
			z.enum([
				'production',
				'sandbox',
			]),
		),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	APNS_KEY_ID: {
		description:
			'Id of the APNs authentication key (.p8): 10 uppercase letters and digits.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(
			z
				.string()
				.trim()
				.regex(/^[A-Z0-9]{10}$/),
		),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	APNS_PRIVATE_KEY: {
		description:
			'PEM of the APNs authentication key (.p8) the push JWT is signed with; \\n escapes are accepted.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(z.string().trim().min(1)),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	APNS_TEAM_ID: {
		description:
			'Apple developer team id the APNs key belongs to: 10 uppercase letters and digits.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(
			z
				.string()
				.trim()
				.regex(/^[A-Z0-9]{10}$/),
		),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	APPLE_CLIENT_ID: {
		description: 'Sign in with Apple client id; unset refuses every token.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	AUTH_APP_URL: {
		description:
			'The auth app: where sign-in starts, invitations open and the e-mail logo is served from.',
		owner: '@turystack/nestjs-oauth',
		schema: z.string().url(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	AWS_ACCESS_KEY_ID: {
		description:
			"Access key the AWS SDK signs with off AWS — the local emulator's (`test`) on a developer machine; on a stage the task or function role signs and the key is never set.",
		owner: 'aws',
		schema: optional(z.string().min(1)),
		secret: true,
		where: [
			'local',
		],
	},
	AWS_ACCOUNT: {
		description: 'AWS account id a stage deploys to.',
		owner: 'pipeline',
		schema: z.string().regex(/^\d{12}$/, 'must be a 12-digit AWS account id'),
		secret: false,
		where: [
			'deploy',
		],
	},
	AWS_ENDPOINT_URL: {
		description:
			"Local AWS emulator endpoint (docker compose's Floci) the API publishes to and `nestjs-events local` provisions on; set only on a developer machine, never on a stage (a function's environment drops every AWS_* key).",
		owner: 'aws',
		schema: optional(z.string().url()),
		secret: false,
		where: [
			'local',
		],
	},
	AWS_REGION: {
		description: 'AWS region; set by ECS/Lambda, declared only off AWS.',
		owner: 'aws',
		schema: requiredString(),
		secret: false,
		where: [
			'runtime',
		],
	},
	AWS_SECRET_ACCESS_KEY: {
		description:
			"Secret of AWS_ACCESS_KEY_ID the AWS SDK signs with off AWS — the local emulator's (`test`) on a developer machine; on a stage the task or function role signs and the secret is never set.",
		owner: 'aws',
		schema: optional(z.string().min(1)),
		secret: true,
		where: [
			'local',
		],
	},
	BLUEPRINT_AMPLIFY_APP_ID: {
		description: 'Amplify app the blueprint is deployed to.',
		owner: 'infra',
		schema: requiredString(),
		secret: false,
		where: [
			'deploy',
		],
	},
	BLUEPRINT_PASSWORD: {
		description: 'The shared password of the blueprint.',
		owner: 'project',
		schema: z.string().min(1),
		secret: true,
		where: [
			'blueprint',
		],
	},
	BLUEPRINT_SESSION_SECRET: {
		description: 'Signs the blueprint session cookie.',
		owner: 'project',
		schema: z.string().min(32),
		secret: true,
		where: [
			'blueprint',
		],
	},
	BLUEPRINT_URL: {
		description: 'Public URL of the deployed blueprint.',
		owner: 'infra',
		schema: z.string().url(),
		secret: false,
		where: [
			'deploy',
		],
	},
	BUCKET_NAME: {
		description: 'The S3 bucket objects are stored in.',
		owner: '@turystack/nestjs-storage',
		schema: requiredString(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	CDN_BASE_URL: {
		description: 'Public base URL objects are served from, when behind a CDN.',
		owner: '@turystack/nestjs-storage',
		schema: optional(z.string().url()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	DATABASE_DIRECT_URL: {
		description:
			'Postgres itself, past the pooler, for the migration: on a stage whose database runs on the host DATABASE_URL names PgBouncer (transaction pooling) and this names Postgres; unset — locally, or on RDS — the migration uses DATABASE_URL.',
		owner: '@turystack/infra',
		schema: optional(postgresUrl()),
		secret: true,
		where: [
			'deploy',
			'local',
		],
	},
	DATABASE_PORT: {
		description: 'Host port the local Postgres container listens on.',
		owner: 'project',
		schema: port(),
		secret: false,
		where: [
			'local',
		],
	},
	DATABASE_URL: {
		description: 'Postgres connection string.',
		owner: '@turystack/nestjs-database',
		schema: postgresUrl(),
		secret: true,
		where: [
			'api',
			'workers',
			'deploy',
		],
	},
	DISCORD_WEBHOOK_ALERTS: {
		description:
			'Discord webhook of #alerts: the AWS alarms, opening and back to OK; read from SSM /<stage>/<project>/DISCORD_WEBHOOK_ALERTS. A secret URL.',
		owner: 'infra',
		schema: z.string().url(),
		secret: true,
		where: [
			'deploy',
		],
	},
	DISCORD_WEBHOOK_BUDGET: {
		description:
			'Discord webhook of #budget: what the AWS account spends; read from SSM /<project>/DISCORD_WEBHOOK_BUDGET, outside every stage. A secret URL.',
		owner: 'infra',
		schema: z.string().url(),
		secret: true,
		where: [
			'deploy',
		],
	},
	DISCORD_WEBHOOK_DEPLOYS: {
		description:
			'Discord webhook of #deploys: a version waiting, published or rolled back; a GitHub repository secret. A secret URL.',
		owner: 'pipeline',
		schema: z.string().url(),
		secret: true,
		where: [
			'deploy',
		],
	},
	DISCORD_WEBHOOK_PIPELINE: {
		description:
			'Discord webhook of #pipeline: failed pull requests, main and the Nightly; a GitHub repository secret. A secret URL.',
		owner: 'pipeline',
		schema: z.string().url(),
		secret: true,
		where: [
			'deploy',
		],
	},
	DISCORD_WEBHOOK_PRODUCTION: {
		description:
			'Discord webhook of #production: a version, a rollback or a smoke that failed there; a GitHub repository secret. A secret URL.',
		owner: 'pipeline',
		schema: z.string().url(),
		secret: true,
		where: [
			'deploy',
		],
	},
	DYNAMODB_ENDPOINT: {
		description: 'DynamoDB endpoint override for a local emulator.',
		owner: '@turystack/nestjs-database',
		schema: optional(z.string().url()),
		secret: false,
		where: [
			'local',
		],
	},
	DYNAMODB_TABLE_PREFIX: {
		description: 'Prefix of every DynamoDB table name.',
		owner: '@turystack/nestjs-database',
		schema: requiredString(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	E2E_DATABASE_URL: {
		description: 'Postgres the end-to-end tests migrate, seed and run against.',
		owner: 'project',
		schema: postgresUrl(),
		secret: true,
		where: [
			'local',
		],
	},
	EGRESS_IPS: {
		description: 'Comma-separated static IPs outbound traffic leaves from.',
		owner: 'infra',
		schema: requiredString(),
		secret: false,
		where: [
			'deploy',
		],
	},
	ELASTICSEARCH_API_KEY: {
		description: 'Elasticsearch API key the logger or search uses.',
		owner: '@turystack/nestjs-logger',
		schema: requiredString(),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	ELASTICSEARCH_NODE: {
		description: 'Elasticsearch node the logger or search uses.',
		owner: '@turystack/nestjs-logger',
		schema: z.string().url(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	EMAIL_FROM: {
		description:
			'The sender of the email the API sends: an address of the stage SES identity.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	EVENT_BUS_NAME: {
		description:
			'The EventBridge bus events are published to; unset on a developer machine, where events are delivered in-process.',
		owner: '@turystack/nestjs-events',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	FACEBOOK_APP_ID: {
		description: 'Facebook app id; unset refuses every token.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	FACEBOOK_APP_SECRET: {
		description: 'Facebook app secret; ties each token to this app.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'api',
		],
	},
	FCM_SERVICE_ACCOUNT: {
		description:
			'JSON key of the Firebase service account FCM HTTP v1 pushes are sent with; unset sends no Android push.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(z.string().trim().min(1)),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	FILE_TRANSFER_TIMEOUT_MILLISECONDS: {
		description: 'Timeout of one file transfer, in milliseconds.',
		owner: '@turystack/nestjs-file-transfer',
		schema: z.coerce.number().int().min(1),
		secret: false,
		where: [
			'workers',
		],
	},
	GEMINI_API_KEY: {
		description:
			'Gemini API key of the content translator (TRANSLATION_PROVIDER=gemini).',
		owner: '@turystack/nestjs-database',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'workers',
		],
	},
	GOOGLE_CLIENT_ID: {
		description: 'Google sign-in client id; unset refuses every token.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	KAPSO_API_KEY: {
		description:
			'API key of the Kapso project WhatsApp messages leave through; needed only with WHATSAPP_DELIVERY=kapso.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	LOG_LEVEL: {
		description:
			'The lowest level written; `debug` lines are dropped at `info`.',
		owner: '@turystack/nestjs-logger',
		schema: z
			.enum([
				'debug',
				'info',
				'warn',
				'error',
			])
			.default('info'),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	METRICS_NAMESPACE: {
		description: 'CloudWatch namespace metrics are published under.',
		owner: '@turystack/nestjs-observability',
		schema: requiredString(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	MICROSOFT_CLIENT_ID: {
		description: 'Microsoft sign-in client id; unset refuses every token.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	MICROSOFT_TENANT_ID: {
		description: 'Microsoft sign-in tenant; unset allows any tenant.',
		owner: '@turystack/nestjs-social-auth',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	NODE_ENV: {
		description: 'Runtime mode of the process.',
		owner: 'project',
		schema: z
			.enum([
				'development',
				'test',
				'production',
			])
			.default('development'),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	OPENAI_API_KEY: {
		description:
			'OpenAI API key of the content translator (TRANSLATION_PROVIDER=openai).',
		owner: '@turystack/nestjs-database',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'workers',
		],
	},
	OPENSEARCH_NODE: {
		description: 'OpenSearch domain endpoint the search indexes live on.',
		owner: '@turystack/nestjs-search',
		schema: z.string().url(),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	PORT: {
		description: 'Port the HTTP server listens on.',
		owner: '@turystack/nestjs-server',
		schema: port(),
		secret: false,
		where: [
			'api',
		],
	},
	PUSH_DELIVERY: {
		description:
			'Where pushes go: local (default when unset) keeps them in the local outbox and never calls APNs or FCM, live sends them.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(
			z.enum([
				'live',
				'local',
			]),
		),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	REALTIME_EVENTS_ENDPOINT: {
		description:
			'AppSync Events HTTP endpoint realtime events are published to with IAM, http:// or https:// ending in /event (the AWS host, or the local emulator); unset keeps them in the local outbox.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(z.string().url()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	REALTIME_EVENTS_NAMESPACES: {
		description:
			'AppSync Events channel namespaces, comma-separated (user,chat): a person’s channel lives in user, the rooms in the others.',
		owner: '@turystack/nestjs-notifications',
		schema: z
			.string()
			.trim()
			.optional()
			.transform((value) =>
				value
					? value
							.split(',')
							.map((namespace) => namespace.trim())
							.filter((namespace) => namespace !== '')
					: undefined,
			)
			.pipe(
				z
					.array(z.string().regex(/^[A-Za-z0-9-]{1,50}$/))
					.min(1)
					.optional(),
			),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	REALTIME_EVENTS_REGION: {
		description:
			'Region realtime publishes are signed for; unset, it is read from the AWS host of REALTIME_EVENTS_ENDPOINT, so any other host (the local emulator) needs it.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(z.string().trim().min(1)),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	REALTIME_EVENTS_WEBSOCKET_ENDPOINT: {
		description:
			'AppSync Events WebSocket endpoint the apps subscribe to, handed to them by the API.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(z.string().url()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	REDIS_URL: {
		description: 'Redis connection string.',
		owner: '@turystack/nestjs-cache',
		schema: redisUrl(),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	SES_CONFIGURATION_SET: {
		description: 'SES configuration set emails are sent with.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	SHUTDOWN_TIMEOUT_MILLISECONDS: {
		description:
			'Milliseconds a shutdown waits for the requests in flight; below the ECS stop timeout.',
		owner: '@turystack/nestjs-server',
		schema: z.coerce.number().int().min(1).max(110_000).default(25_000),
		secret: false,
		where: [
			'api',
		],
	},
	SMTP_URL: {
		description:
			'The SMTP server emails are sent through, smtps://<user>:<password>@<host>:465 with both URL-encoded; unset, SES sends them.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(
			z
				.string()
				.url()
				.regex(/^smtps?:\/\//, 'must start with smtp:// or smtps://'),
		),
		secret: true,
		where: [
			'workers',
		],
	},
	STAGE: {
		description:
			'The stage: one the project deploys (dev, stg, prd, its own) set by the pipeline; a developer’s own (joao) on their machine.',
		owner: 'infra',
		schema: stageNameSchema,
		secret: false,
		where: [
			'api',
			'workers',
			'deploy',
		],
	},
	TEST_API_KEY: {
		description: 'Opens the test audience to the E2E suite; unset closes it.',
		owner: '@turystack/nestjs-testing',
		schema: optional(z.string().min(32)),
		secret: true,
		where: [
			'api',
		],
	},
	TEST_DATABASE_URL: {
		description:
			'Postgres server the tests make a disposable database on, copied per test file.',
		owner: '@turystack/nestjs-testing',
		schema: postgresUrl(),
		secret: true,
		where: [
			'local',
		],
	},
	TEST_EMAIL_DOMAIN: {
		description: 'The domain every test tenant address is created under.',
		owner: '@turystack/nestjs-testing',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	TEST_INBOX_BUCKET: {
		description:
			'The bucket the stage test inbox receives into; unset keeps the mailbox in memory.',
		owner: '@turystack/nestjs-testing',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
		],
	},
	TRANSLATION_MODEL: {
		description:
			'Model id the content translator calls; required unless TRANSLATION_PROVIDER=none or local.',
		owner: '@turystack/nestjs-database',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'workers',
		],
	},
	TRANSLATION_PROVIDER: {
		description:
			'LLM of the content translator: anthropic (default when unset), openai, gemini, local (no LLM: "[<locale>] <text>", for local and E2E stages), or none to turn it off.',
		owner: '@turystack/nestjs-database',
		schema: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z
				.enum([
					'anthropic',
					'openai',
					'gemini',
					'local',
					'none',
				])
				.default('anthropic'),
		),
		secret: false,
		where: [
			'workers',
		],
	},
	VITE_API_BASE_URL: {
		description: 'Base URL the browser calls the API at.',
		owner: 'project',
		schema: z.string().url(),
		secret: false,
		where: [
			'site',
		],
	},
	WHATSAPP_ACCESS_TOKEN: {
		description:
			'System user token the WhatsApp Cloud API is called with; needed only with WHATSAPP_DELIVERY=meta.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: true,
		where: [
			'api',
			'workers',
		],
	},
	WHATSAPP_DELIVERY: {
		description:
			'Where WhatsApp messages go: local (default when unset) keeps them in the local inbox and never calls Meta, meta sends them through the Cloud API, kapso through Kapso.',
		owner: '@turystack/nestjs-notifications',
		schema: z.preprocess(
			(value) => (value === '' ? undefined : value),
			z
				.enum([
					'kapso',
					'local',
					'meta',
				])
				.default('local'),
		),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	WHATSAPP_OTP_TEMPLATE_LANGUAGES: {
		description:
			"Meta's language codes the one-time password template was approved in, comma-separated, the fallback first (pt_BR,en_US,es); required with WHATSAPP_DELIVERY=meta and kapso.",
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'workers',
		],
	},
	WHATSAPP_OTP_TEMPLATE_NAME: {
		description:
			"Name in WhatsApp Manager of the one-time password template (Meta's authentication category); required with WHATSAPP_DELIVERY=meta and kapso.",
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'workers',
		],
	},
	WHATSAPP_PHONE_NUMBER_ID: {
		description:
			'Id of the WhatsApp business number messages leave from; the webhook records only its statuses.',
		owner: '@turystack/nestjs-notifications',
		schema: optional(requiredString()),
		secret: false,
		where: [
			'api',
			'workers',
		],
	},
	WORKERS_ROLE_ARN: {
		description: 'IAM role the workers Lambdas run as.',
		owner: '@turystack/nestjs-events',
		schema: requiredString(),
		secret: false,
		where: [
			'deploy',
		],
	},
	WORKERS_VPC_SECURITY_GROUPS: {
		description: 'Comma-separated security groups of the workers Lambdas.',
		owner: '@turystack/nestjs-events',
		schema: requiredString(),
		secret: false,
		where: [
			'deploy',
		],
	},
	WORKERS_VPC_SUBNETS: {
		description: 'Comma-separated subnets the workers Lambdas run in.',
		owner: '@turystack/nestjs-events',
		schema: requiredString(),
		secret: false,
		where: [
			'deploy',
		],
	},
} as const satisfies Readonly<Record<string, EnvEntry>>

export type EnvName = keyof typeof ENV

/**
 * The shape for `defineConfigSchema`, spelled and validated by the catalog:
 * `defineConfigSchema({ ...envSchema('PORT', 'DATABASE_URL'), MY_KEY: z.string() })`.
 */
export function envSchema<const Name extends EnvName>(
	...names: Name[]
): {
	[Key in Name]: (typeof ENV)[Key]['schema']
} {
	return Object.fromEntries(
		names.map((name) => [
			name,
			ENV[name].schema,
		]),
	) as {
		[Key in Name]: (typeof ENV)[Key]['schema']
	}
}
