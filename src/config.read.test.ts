import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
	afterAll,
	afterEach,
	describe,
	expect,
	expectTypeOf,
	it,
	vi,
} from 'vitest'

import { readEnvironment } from '@/config.read.js'

import { envSchema } from '@/env/env.catalog.js'
import { readEnvironment as readEnvironmentFromEnv } from '@/env/index.js'

const directory = mkdtempSync(path.join(tmpdir(), 'nestjs-config-read-'))
const envFile = path.join(directory, '.env')

writeFileSync(
	envFile,
	'DATABASE_URL=postgresql://file:file@localhost:5432/file\nPORT=4000\n',
)

afterAll(() => {
	rmSync(directory, {
		force: true,
		recursive: true,
	})
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('readEnvironment', () => {
	it('reads the env file when the environment does not set the variable', () => {
		vi.stubEnv('DATABASE_URL', undefined)

		expect(
			readEnvironment({
				envFilePath: envFile,
				schema: envSchema('DATABASE_URL'),
			}),
		).toEqual({
			DATABASE_URL: 'postgresql://file:file@localhost:5432/file',
		})
	})

	it('lets a variable the environment injects win over the env file', () => {
		vi.stubEnv('DATABASE_URL', 'postgresql://ci:ci@database:5432/ci')

		expect(
			readEnvironment({
				envFilePath: envFile,
				schema: envSchema('DATABASE_URL'),
			}).DATABASE_URL,
		).toBe('postgresql://ci:ci@database:5432/ci')
	})

	it('reads the environment alone when the env file does not exist', () => {
		vi.stubEnv('DATABASE_URL', 'postgresql://ci:ci@database:5432/ci')

		expect(
			readEnvironment({
				envFilePath: path.join(directory, 'missing.env'),
				schema: envSchema('DATABASE_URL'),
			}).DATABASE_URL,
		).toBe('postgresql://ci:ci@database:5432/ci')
	})

	it('parses with the catalogue validators, typed', () => {
		vi.stubEnv('PORT', undefined)

		const values = readEnvironment({
			envFilePath: envFile,
			schema: envSchema('PORT'),
		})

		expect(values.PORT).toBe(4000)
		expectTypeOf(values.PORT).toEqualTypeOf<number>()
	})

	it('lists every invalid variable at once, naming itself', () => {
		vi.stubEnv('DATABASE_URL', 'mysql://nope')
		vi.stubEnv('REDIS_URL', undefined)

		expect(() =>
			readEnvironment({
				envFilePath: false,
				schema: envSchema('DATABASE_URL', 'REDIS_URL'),
			}),
		).toThrow(
			/^\[readEnvironment\] Invalid environment configuration — DATABASE_URL: .+ · REDIS_URL: /,
		)
	})

	it('is the same function from the Nest-free `./env` entry', () => {
		expect(readEnvironmentFromEnv).toBe(readEnvironment)
	})
})
