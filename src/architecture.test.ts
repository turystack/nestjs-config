import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import {
	clearConfigArchitecture,
	describeArchitecture,
	describeConfigArchitecture,
} from '@/architecture.js'
import { defineConfigSchema } from '@/config.schema.js'

import { envSchema } from '@/env/env.catalog.js'
import { ORIGIN_SCHEMA } from '@/env/env.origin.js'

const SENTINEL = 'sentinel-value-that-must-never-leak-9f3c'

describe('config architecture', () => {
	beforeEach(() => {
		clearConfigArchitecture()
	})

	afterEach(() => {
		delete process.env.ACCESS_SECRET
		delete process.env.HOME_MADE
		clearConfigArchitecture()
	})

	it('records every variable of a schema, sorted, with its secrecy and optionality', () => {
		const schema = defineConfigSchema({
			...envSchema('DATABASE_URL', 'ACCESS_SECRET', 'PORT'),
			CONSOLE_ORIGIN: ORIGIN_SCHEMA,
			HOME_MADE: z.string().optional(),
		})

		expect(Object.keys(schema)).toContain('HOME_MADE')
		const [section] = describeArchitecture()

		expect(section.section).toBe('config')
		expect(section.source).toBe('@turystack/nestjs-config')
		expect(section.version).toBe(1)
		expect(section.items.map(({ id }) => id)).toEqual([
			'ACCESS_SECRET',
			'CONSOLE_ORIGIN',
			'DATABASE_URL',
			'HOME_MADE',
			'PORT',
		])
		expect(section.items[0]).toMatchObject({
			catalogued: true,
			id: 'ACCESS_SECRET',
			optional: false,
			secret: true,
		})
		expect(section.items[0].description).toEqual(expect.any(String))
		expect(section.items[1]).toEqual({
			catalogued: true,
			id: 'CONSOLE_ORIGIN',
			optional: false,
			secret: false,
		})
		expect(section.items[3]).toEqual({
			catalogued: false,
			id: 'HOME_MADE',
			optional: true,
			secret: null,
		})
	})

	it('never carries a value: the environment and the defaults stay out', () => {
		process.env.ACCESS_SECRET = SENTINEL
		process.env.HOME_MADE = SENTINEL
		defineConfigSchema({
			...envSchema('ACCESS_SECRET'),
			HOME_MADE: z.string().default(`${SENTINEL}-default`),
		})

		const json = JSON.stringify(describeArchitecture())

		expect(json).not.toContain(SENTINEL)
		for (const item of describeArchitecture()[0].items) {
			expect(Object.keys(item).sort()).toEqual(
				expect.arrayContaining([
					'catalogued',
					'id',
					'optional',
					'secret',
				]),
			)
			for (const key of Object.keys(item)) {
				expect([
					'catalogued',
					'description',
					'id',
					'optional',
					'secret',
				]).toContain(key)
			}
		}
	})

	it('is plain JSON, lives on globalThis and has nothing to say without a schema', () => {
		expect(describeArchitecture()).toEqual([])
		defineConfigSchema(envSchema('PORT'))

		const sections = describeConfigArchitecture()

		expect(JSON.parse(JSON.stringify(sections))).toEqual(sections)
		const registry = (
			globalThis as Record<
				symbol,
				| {
						variables: Map<string, unknown>
				  }
				| undefined
			>
		)[Symbol.for('@turystack/nestjs-config:architecture')]
		expect(registry?.variables.has('PORT')).toBe(true)
	})

	it('overwrites a redefined variable instead of listing it twice', () => {
		defineConfigSchema({
			HOME_MADE: z.string(),
		})
		defineConfigSchema({
			HOME_MADE: z.string().optional(),
		})

		expect(describeArchitecture()[0].items).toEqual([
			{
				catalogued: false,
				id: 'HOME_MADE',
				optional: true,
				secret: null,
			},
		])
	})
})
