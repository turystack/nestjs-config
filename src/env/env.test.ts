import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

import { defineConfigSchema } from '@/config.schema.js'

import { ENV_ALIASES } from '@/env/env.aliases.js'
import {
	ENV,
	type EnvName,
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
import { isCatalogued, ORIGIN_SCHEMA, originEnvName } from '@/env/env.origin.js'
import { streamEnvName } from '@/env/env.stream.js'

const WHERE = [
	'api',
	'workers',
	'site',
	'blueprint',
	'deploy',
	'local',
	'runtime',
]

describe('ENV', () => {
	it.each(Object.entries(ENV))(
		'%s has an owner, a place and a one-line description',
		(_name, entry) => {
			expect(entry.owner.length).toBeGreaterThan(0)
			expect(entry.where.length).toBeGreaterThan(0)
			expect(entry.where.every((where) => WHERE.includes(where))).toBe(true)
			expect(entry.description.length).toBeGreaterThan(0)
			expect(entry.description).not.toContain('\n')
			expect(typeof entry.secret).toBe('boolean')
		},
	)

	it('spells every name in UPPER_SNAKE', () => {
		for (const name of Object.keys(ENV)) {
			expect(name).toMatch(/^[A-Z][A-Z0-9_]*$/)
		}
	})

	it('keeps the literal keys in the type', () => {
		expectTypeOf<EnvName>().toEqualTypeOf<keyof typeof ENV>()
		expectTypeOf<'DATABASE_URL'>().toExtend<EnvName>()
		expectTypeOf<'JWT_SECRET'>().not.toExtend<EnvName>()
	})
})

describe('envSchema', () => {
	it('returns the catalog validator under each name asked for', () => {
		const shape = envSchema('PORT', 'DATABASE_URL')

		expect(Object.keys(shape)).toEqual([
			'PORT',
			'DATABASE_URL',
		])
		expect(shape.PORT).toBe(ENV.PORT.schema)
		expect(shape.DATABASE_URL).toBe(ENV.DATABASE_URL.schema)
	})

	it('keeps literal key types and each validator type', () => {
		const shape = envSchema('PORT', 'LOG_LEVEL')

		expectTypeOf<keyof typeof shape>().toEqualTypeOf<'PORT' | 'LOG_LEVEL'>()
		expectTypeOf(shape.PORT).toEqualTypeOf(ENV.PORT.schema)
		expectTypeOf<z.output<typeof shape.LOG_LEVEL>>().toEqualTypeOf<
			'debug' | 'info' | 'warn' | 'error'
		>()
	})

	it('spreads into defineConfigSchema beside project keys', () => {
		const schema = defineConfigSchema({
			...envSchema('NODE_ENV', 'PORT'),
			OWN_KEY: z.string(),
		})
		const parsed = z.object(schema).parse({
			OWN_KEY: 'x',
			PORT: '3000',
		})

		expect(parsed).toEqual({
			NODE_ENV: 'development',
			OWN_KEY: 'x',
			PORT: 3000,
		})
		expectTypeOf(parsed.PORT).toEqualTypeOf<number>()
	})

	it('validates with the catalog rules', () => {
		const schema = z.object(envSchema('PORT', 'ACCESS_SECRET'))

		expect(
			schema.safeParse({
				ACCESS_SECRET: 'short',
				PORT: '3000',
			}).success,
		).toBe(false)
		expect(
			schema.safeParse({
				ACCESS_SECRET: 'k'.repeat(32),
				PORT: '3.5',
			}).success,
		).toBe(false)
	})

	it('takes the local translator beside the LLMs and none, anthropic when unset', () => {
		const schema = z.object(envSchema('TRANSLATION_PROVIDER'))

		expect(
			schema.parse({
				TRANSLATION_PROVIDER: 'local',
			}),
		).toEqual({
			TRANSLATION_PROVIDER: 'local',
		})
		expect(schema.parse({})).toEqual({
			TRANSLATION_PROVIDER: 'anthropic',
		})
		expect(
			schema.safeParse({
				TRANSLATION_PROVIDER: 'mock',
			}).success,
		).toBe(false)
	})

	it('keeps WhatsApp messages in the local inbox unless a stage names a sender', () => {
		const schema = z.object(envSchema('WHATSAPP_DELIVERY'))
		const read = (WHATSAPP_DELIVERY?: string) =>
			schema.safeParse({
				WHATSAPP_DELIVERY,
			})

		expect(read().data).toEqual({
			WHATSAPP_DELIVERY: 'local',
		})
		expect(read('').data).toEqual({
			WHATSAPP_DELIVERY: 'local',
		})
		expect(read('meta').data).toEqual({
			WHATSAPP_DELIVERY: 'meta',
		})
		expect(read('twilio').success).toBe(false)
	})

	it('drains for 25 seconds by default, below the 30 seconds ECS waits before SIGKILL', () => {
		const schema = z.object(envSchema('SHUTDOWN_TIMEOUT_MILLISECONDS'))

		expect(schema.parse({})).toEqual({
			SHUTDOWN_TIMEOUT_MILLISECONDS: 25_000,
		})
		expect(
			schema.parse({
				SHUTDOWN_TIMEOUT_MILLISECONDS: '5000',
			}),
		).toEqual({
			SHUTDOWN_TIMEOUT_MILLISECONDS: 5000,
		})
		expect(
			schema.safeParse({
				SHUTDOWN_TIMEOUT_MILLISECONDS: '0',
			}).success,
		).toBe(false)
		// Past the longest stop timeout Fargate allows (120 s), the kill lands first.
		expect(
			schema.safeParse({
				SHUTDOWN_TIMEOUT_MILLISECONDS: '120000',
			}).success,
		).toBe(false)
	})
})

describe('ENV_ALIASES', () => {
	it.each(Object.entries(ENV_ALIASES))(
		'%s points to the catalog name %s',
		(alias, canonical) => {
			expect(Object.hasOwn(ENV, canonical)).toBe(true)
			expect(Object.hasOwn(ENV, alias)).toBe(false)
			expect(isCatalogued(alias)).toBe(false)
		},
	)
})

describe('originEnvName', () => {
	it.each([
		[
			'console',
			'CONSOLE_ORIGIN',
		],
		[
			'back-office',
			'BACK_OFFICE_ORIGIN',
		],
		[
			'admin',
			'ADMIN_ORIGIN',
		],
		[
			'self-service-portal',
			'SELF_SERVICE_PORTAL_ORIGIN',
		],
	])('%s → %s', (audience, name) => {
		expect(originEnvName(audience)).toBe(name)
		expect(isCatalogued(name)).toBe(true)
	})

	it('validates an origin as a URL', () => {
		expect(ORIGIN_SCHEMA.safeParse('http://localhost:5173').success).toBe(true)
		expect(ORIGIN_SCHEMA.safeParse('localhost').success).toBe(false)
	})
})

describe('streamEnvName', () => {
	it.each([
		[
			'order',
			'STREAM_ORDER',
		],
		[
			'order_item',
			'STREAM_ORDER_ITEM',
		],
		[
			'order-item',
			'STREAM_ORDER_ITEM',
		],
		[
			'orderItem',
			'STREAM_ORDER_ITEM',
		],
		[
			'audit_event2',
			'STREAM_AUDIT_EVENT2',
		],
	])('%s → %s', (table, name) => {
		expect(streamEnvName(table)).toBe(name)
		expect(isCatalogued(name)).toBe(true)
	})
})

describe('isCatalogued', () => {
	it('accepts every catalog key', () => {
		for (const name of Object.keys(ENV)) {
			expect(isCatalogued(name)).toBe(true)
		}
	})

	it.each([
		'CONSOLE_ORIGIN',
		'BACK_OFFICE_ORIGIN',
		'A1_ORIGIN',
	])('accepts the origin pattern: %s', (name) => {
		expect(isCatalogued(name)).toBe(true)
	})

	it.each([
		'STREAM_ORDER',
		'STREAM_ORDER_ITEM',
		'STREAM_A1',
	])('accepts the stream pattern: %s', (name) => {
		expect(isCatalogued(name)).toBe(true)
	})

	it.each([
		'JWT_SECRET',
		'MY_KEY',
		'_ORIGIN',
		'ORIGIN',
		'console_ORIGIN',
		'1A_ORIGIN',
		'CONSOLE_ORIGIN_URL',
		'STREAM_',
		'STREAM',
		'STREAM_order',
		'STREAM_1ORDER',
		'MY_STREAM_ORDER',
		'toString',
		'constructor',
	])('refuses %s', (name) => {
		expect(isCatalogued(name)).toBe(false)
	})
})

describe('the catalog validators', () => {
	const parse = (name: EnvName, value: unknown) =>
		ENV[name].schema.safeParse(value)

	it.each([
		'AWS_REGION',
		'BLUEPRINT_AMPLIFY_APP_ID',
		'BUCKET_NAME',
		'DYNAMODB_TABLE_PREFIX',
		'EGRESS_IPS',
		'ELASTICSEARCH_API_KEY',
		'METRICS_NAMESPACE',
		'WORKERS_ROLE_ARN',
		'WORKERS_VPC_SECURITY_GROUPS',
		'WORKERS_VPC_SUBNETS',
	] as const)('%s refuses an empty value and accepts a filled one', (name) => {
		expect(parse(name, '').success).toBe(false)
		expect(parse(name, undefined).success).toBe(false)
		expect(parse(name, 'x').success).toBe(true)
	})

	it.each([
		[
			'APPLE_CLIENT_ID',
			'com.acme.web',
		],
		[
			'GOOGLE_CLIENT_ID',
			'1234.apps.googleusercontent.com',
		],
		[
			'MICROSOFT_TENANT_ID',
			'common',
		],
		[
			'SES_CONFIGURATION_SET',
			'default',
		],
		[
			'CDN_BASE_URL',
			'https://cdn.acme.com',
		],
		[
			'DYNAMODB_ENDPOINT',
			'http://localhost:8000',
		],
		[
			'EVENT_BUS_NAME',
			'dev-acme-bus',
		],
		[
			'AWS_ENDPOINT_URL',
			'http://127.0.0.1:4566',
		],
		[
			'REALTIME_EVENTS_ENDPOINT',
			'https://abc.appsync-api.us-east-1.amazonaws.com/event',
		],
		[
			'REALTIME_EVENTS_WEBSOCKET_ENDPOINT',
			'wss://abc.appsync-realtime-api.us-east-1.amazonaws.com/event/realtime',
		],
		[
			'REALTIME_EVENTS_ENDPOINT',
			'http://appsync-events:4580/event',
		],
		[
			'REALTIME_EVENTS_REGION',
			'us-east-1',
		],
		[
			'APNS_ENVIRONMENT',
			'sandbox',
		],
		[
			'APNS_KEY_ID',
			'ABC123DEFG',
		],
		[
			'APNS_TEAM_ID',
			'TEAM123456',
		],
		[
			'APNS_PRIVATE_KEY',
			'-----BEGIN PRIVATE KEY-----',
		],
		[
			'FCM_SERVICE_ACCOUNT',
			'{"project_id":"acme"}',
		],
		[
			'PUSH_DELIVERY',
			'live',
		],
	] as const)(
		'%s reads KEY= as unset and keeps a real value',
		(name, value) => {
			expect(parse(name, '')).toEqual({
				data: undefined,
				success: true,
			})
			expect(parse(name, undefined).success).toBe(true)
			expect(parse(name, value)).toEqual({
				data: value,
				success: true,
			})
		},
	)

	it('boots a schema whose optional keys were copied empty from .env.example', () => {
		const schema = z.object(
			envSchema('GOOGLE_CLIENT_ID', 'APPLE_CLIENT_ID', 'CDN_BASE_URL'),
		)

		expect(
			schema.parse({
				APPLE_CLIENT_ID: '',
				CDN_BASE_URL: '',
				GOOGLE_CLIENT_ID: '',
			}),
		).toEqual({
			APPLE_CLIENT_ID: undefined,
			CDN_BASE_URL: undefined,
			GOOGLE_CLIENT_ID: undefined,
		})
	})

	it('reads APNS_BUNDLE_IDS as the bundle id of each audience, KEY= as unset', () => {
		expect(
			parse(
				'APNS_BUNDLE_IDS',
				'member=com.acme.member, management = com.acme.management',
			),
		).toEqual({
			data: {
				management: 'com.acme.management',
				member: 'com.acme.member',
			},
			success: true,
		})
		expect(parse('APNS_BUNDLE_IDS', '')).toEqual({
			data: undefined,
			success: true,
		})
		expect(parse('APNS_BUNDLE_IDS', 'com.acme.member').success).toBe(false)
		expect(parse('APNS_BUNDLE_IDS', 'member=').success).toBe(false)
	})

	it('reads REALTIME_EVENTS_NAMESPACES as a list, KEY= as unset', () => {
		expect(parse('REALTIME_EVENTS_NAMESPACES', 'user, chat')).toEqual({
			data: [
				'user',
				'chat',
			],
			success: true,
		})
		expect(parse('REALTIME_EVENTS_NAMESPACES', '')).toEqual({
			data: undefined,
			success: true,
		})
		expect(parse('REALTIME_EVENTS_NAMESPACES', undefined).success).toBe(true)
		expect(parse('REALTIME_EVENTS_NAMESPACES', ',').success).toBe(false)
		expect(parse('REALTIME_EVENTS_NAMESPACES', 'user/chat').success).toBe(false)
	})

	it.each([
		'APNS_KEY_ID',
		'APNS_TEAM_ID',
	] as const)('%s takes only an Apple 10-character id', (name) => {
		expect(parse(name, 'abc123defg').success).toBe(false)
		expect(parse(name, 'ABC123').success).toBe(false)
	})

	it('takes APNS_ENVIRONMENT and PUSH_DELIVERY only from their values', () => {
		expect(parse('APNS_ENVIRONMENT', 'development').success).toBe(false)
		expect(parse('PUSH_DELIVERY', 'apns').success).toBe(false)
	})

	it('keeps the push keys secret where they sign', () => {
		expect(ENV.APNS_PRIVATE_KEY.secret).toBe(true)
		expect(ENV.FCM_SERVICE_ACCOUNT.secret).toBe(true)
		expect(ENV.KAPSO_API_KEY.secret).toBe(true)
		expect(ENV.APNS_KEY_ID.secret).toBe(false)
	})

	it.each([
		'REALTIME_EVENTS_ENDPOINT',
		'REALTIME_EVENTS_WEBSOCKET_ENDPOINT',
	] as const)('%s refuses a value that is not a URL', (name) => {
		expect(parse(name, 'appsync-api.us-east-1.amazonaws.com').success).toBe(
			false,
		)
	})

	it.each([
		'DATABASE_URL',
		'E2E_DATABASE_URL',
	] as const)('%s takes only a Postgres URL', (name) => {
		expect(
			parse(name, 'postgres://acme:acme@localhost:5432/acme').success,
		).toBe(true)
		expect(
			parse(name, 'postgresql://acme:acme@localhost:5432/acme_e2e').success,
		).toBe(true)
		expect(parse(name, 'mysql://acme:acme@localhost:3306/acme').success).toBe(
			false,
		)
		expect(parse(name, 'https://acme.com').success).toBe(false)
		expect(parse(name, '').success).toBe(false)
	})

	it('takes DATABASE_DIRECT_URL as an optional Postgres URL', () => {
		expect(parse('DATABASE_DIRECT_URL', '')).toEqual({
			data: undefined,
			success: true,
		})
		expect(parse('DATABASE_DIRECT_URL', undefined).success).toBe(true)
		expect(
			parse(
				'DATABASE_DIRECT_URL',
				'postgresql://turystack:secret@10.0.0.10:5432/acme',
			).success,
		).toBe(true)
		expect(
			parse('DATABASE_DIRECT_URL', 'mysql://acme:acme@localhost:3306/acme')
				.success,
		).toBe(false)
		expect(ENV.DATABASE_DIRECT_URL.secret).toBe(true)
	})

	it('takes only a Redis URL for REDIS_URL', () => {
		expect(parse('REDIS_URL', 'redis://localhost:6379').success).toBe(true)
		expect(parse('REDIS_URL', 'rediss://cache.acme.com:6380').success).toBe(
			true,
		)
		expect(parse('REDIS_URL', 'http://localhost:6379').success).toBe(false)
		expect(parse('REDIS_URL', 'localhost:6379').success).toBe(false)
	})

	it('takes only a URL for OPENSEARCH_NODE, owned by nestjs-search', () => {
		expect(
			parse('OPENSEARCH_NODE', 'https://search-acme.sa-east-1.es.amazonaws.com')
				.success,
		).toBe(true)
		expect(parse('OPENSEARCH_NODE', 'search-acme').success).toBe(false)
		expect(parse('OPENSEARCH_NODE', '').success).toBe(false)
		expect(ENV.OPENSEARCH_NODE).toMatchObject({
			owner: '@turystack/nestjs-search',
			secret: false,
			where: [
				'api',
				'workers',
			],
		})
	})

	it.each([
		'PORT',
		'DATABASE_PORT',
	] as const)('%s is a TCP port', (name) => {
		expect(parse(name, '1').success).toBe(true)
		expect(parse(name, '65535')).toEqual({
			data: 65535,
			success: true,
		})
		expect(parse(name, '0').success).toBe(false)
		expect(parse(name, '65536').success).toBe(false)
		expect(parse(name, '3.5').success).toBe(false)
	})

	it.each([
		[
			'DISCORD_WEBHOOK_ALERTS',
			'infra',
		],
		[
			'DISCORD_WEBHOOK_BUDGET',
			'infra',
		],
		[
			'DISCORD_WEBHOOK_DEPLOYS',
			'pipeline',
		],
		[
			'DISCORD_WEBHOOK_PIPELINE',
			'pipeline',
		],
		[
			'DISCORD_WEBHOOK_PRODUCTION',
			'pipeline',
		],
	] as const)(
		'keeps %s a secret of the %s, read at deploy only',
		(name, owner) => {
			expect(ENV[name]).toMatchObject({
				owner,
				secret: true,
				where: [
					'deploy',
				],
			})
			expect(parse(name, 'https://discord.com/api/webhooks/1/x').success).toBe(
				true,
			)
			expect(parse(name, 'not a url').success).toBe(false)
		},
	)

	it('keeps AWS_ENDPOINT_URL, the AWS SDK’s own emulator URL, to a developer machine', () => {
		expect(ENV.AWS_ENDPOINT_URL.owner).toBe('aws')
		expect(ENV.AWS_ENDPOINT_URL.where).toEqual([
			'local',
		])
		expect(ENV.AWS_ENDPOINT_URL.secret).toBe(false)
		expect(parse('AWS_ENDPOINT_URL', 'not a url').success).toBe(false)
	})

	it('keeps the AWS SDK credential pair a secret of a developer machine, the role signing on a stage', () => {
		for (const name of [
			'AWS_ACCESS_KEY_ID',
			'AWS_SECRET_ACCESS_KEY',
		] as const) {
			expect(ENV[name].owner).toBe('aws')
			expect(ENV[name].where).toEqual([
				'local',
			])
			expect(ENV[name].secret).toBe(true)
			expect(parse(name, 'test')).toEqual({
				data: 'test',
				success: true,
			})
			expect(parse(name, undefined).success).toBe(true)
		}
	})

	it('takes a 12-digit AWS account id', () => {
		expect(parse('AWS_ACCOUNT', '123456789012').success).toBe(true)
		expect(parse('AWS_ACCOUNT', '12345').success).toBe(false)
	})

	it('names STAGE for the pipeline and the apps', () => {
		expect(ENV.STAGE.owner).toBe('infra')
		expect(ENV.STAGE.where).toEqual([
			'api',
			'workers',
			'deploy',
		])
		expect(ENV.AWS_ACCOUNT.owner).toBe('pipeline')
		expect(ENV.AWS_ACCOUNT.where).toEqual([
			'deploy',
		])
	})

	it.each([
		'dev',
		'stg',
		'prd',
		'joao',
		'christopher1',
		'local',
		'a',
	])('takes %s as STAGE: a deploy stage or a developer’s own', (stage) => {
		expect(parse('STAGE', stage).success).toBe(true)
		expect(isStageName(stage)).toBe(true)
	})

	it.each([
		[
			'christopher12',
			'13 characters, over the 12',
		],
		[
			'chris-topher',
			'a hyphen: the stage is the first segment of <stage>-<project>-…',
		],
		[
			'Joao',
			'uppercase',
		],
		[
			'1joao',
			'a digit first',
		],
		[
			'joao_g',
			'an underscore',
		],
		[
			'',
			'empty',
		],
	])('refuses %j as STAGE: %s', (stage) => {
		expect(parse('STAGE', stage).success).toBe(false)
		expect(isStageName(stage)).toBe(false)
	})

	it.each([
		...RESERVED_STAGE_NAMES,
	])(
		'refuses %j as STAGE: it reads as a deploy stage, and a guard compares to prd',
		(stage) => {
			expect(parse('STAGE', stage).success).toBe(false)
		},
	)

	it('keeps 12 as the longest stage, the pattern without hyphens', () => {
		expect(STAGE_NAME_MAX_LENGTH).toBe(12)
		expect(STAGE_NAME_PATTERN.test('joao')).toBe(true)
		expect(STAGE_NAME_PATTERN.test('jo-ao')).toBe(false)
		expect(stageNameSchema.safeParse('x'.repeat(12)).success).toBe(true)
		expect(stageNameSchema.safeParse('x'.repeat(13)).success).toBe(false)
	})

	it('types STAGE as a stage name, and the standard three are such names', () => {
		const shape = envSchema('STAGE')

		expect(STAGES).toEqual([
			'dev',
			'stg',
			'prd',
		])
		expect(STAGES.every(isStageName)).toBe(true)
		expectTypeOf<z.output<typeof shape.STAGE>>().toEqualTypeOf<StageName>()
		expectTypeOf<Stage>().toEqualTypeOf<string>()
	})

	it('orders the stages of a project: dev, its own as written, stg, prd', () => {
		expect(
			inPromotionOrder([
				'prd',
				'qa',
				'stg',
				'demo',
				'dev',
			]),
		).toEqual([
			'dev',
			'qa',
			'demo',
			'stg',
			'prd',
		])
	})

	it('takes an SMTP server as an smtp or smtps URL, and none when SES sends', () => {
		expect(parse('SMTP_URL', undefined).success).toBe(true)
		expect(
			parse('SMTP_URL', 'smtps://ana%40acme.com:x@mail.acme.com:465').success,
		).toBe(true)
		expect(parse('SMTP_URL', 'https://mail.acme.com').success).toBe(false)
	})

	it('types an optional key as string | undefined', () => {
		const shape = envSchema('GOOGLE_CLIENT_ID')

		expectTypeOf<z.output<typeof shape.GOOGLE_CLIENT_ID>>().toEqualTypeOf<
			string | undefined
		>()
	})
})
