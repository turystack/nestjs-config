import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

import {
	describeEnvNamesInDocs,
	type EnvNameUse,
	envNameUsesIn,
	handWrittenCatalogKeys,
	isKnownEnvNameUse,
	packageDocs,
} from '@/testing/env-names-in-docs.js'

const FENCE = '```'

const PACKAGE_ROOT = mkdtempSync(path.join(tmpdir(), 'env-names-in-docs-'))
const SOURCE_DIRECTORY = path.join(PACKAGE_ROOT, 'src')

mkdirSync(path.join(SOURCE_DIRECTORY, 'nested'), {
	recursive: true,
})
mkdirSync(path.join(SOURCE_DIRECTORY, 'node_modules', 'linked'), {
	recursive: true,
})
mkdirSync(path.join(PACKAGE_ROOT, 'example'), {
	recursive: true,
})
writeFileSync(
	path.join(PACKAGE_ROOT, 'README.md'),
	[
		"config.get('AWS_REGION')",
		'process.env.API_URL',
		"process.env['ACCESS_SECRET']",
		'',
		'defineConfigSchema({',
		'  AWS_ACCOUNT: z.string(),',
		"  ...envSchema('AUTH_APP_URL'),",
		'})',
		'',
		`${FENCE}bash`,
		'export APPLE_CLIENT_ID=abc',
		FENCE,
		'',
		`${FENCE}ts`,
		'NOT_IN_A_SHELL_BLOCK=1',
		FENCE,
		'',
		'| Token | Meaning |',
		'| `POSTGRES_URL` | an alias |',
	].join('\n'),
)
writeFileSync(path.join(SOURCE_DIRECTORY, 'nested', 'GUIDE.md'), '# Guide')
writeFileSync(path.join(SOURCE_DIRECTORY, 'notes.txt'), 'not markdown')
writeFileSync(
	path.join(SOURCE_DIRECTORY, 'node_modules', 'linked', 'README.md'),
	'# A linked package',
)
writeFileSync(path.join(PACKAGE_ROOT, 'example', 'EXAMPLE.md'), '# Example')

afterAll(() => {
	rmSync(PACKAGE_ROOT, {
		force: true,
		recursive: true,
	})
})

function use(name: string, overrides: Partial<EnvNameUse> = {}): EnvNameUse {
	return {
		doc: 'README.md',
		handWritten: false,
		name,
		table: false,
		...overrides,
	}
}

describe('packageDocs', () => {
	it('reads the README and every .md under src and example, never node_modules', () => {
		const docs = packageDocs(PACKAGE_ROOT, SOURCE_DIRECTORY).map((doc) =>
			path.relative(PACKAGE_ROOT, doc),
		)

		expect(docs.sort()).toEqual([
			'README.md',
			path.join('example', 'EXAMPLE.md'),
			path.join('src', 'nested', 'GUIDE.md'),
		])
	})

	it('reads nothing from a package without docs', () => {
		const missing = path.join(PACKAGE_ROOT, 'missing')

		expect(packageDocs(missing, path.join(missing, 'src'))).toEqual([])
	})
})

describe('envNameUsesIn', () => {
	const uses = envNameUsesIn(path.join(PACKAGE_ROOT, 'README.md'), PACKAGE_ROOT)

	it('finds a name in every place a doc spells one', () => {
		expect(uses).toEqual([
			use('AWS_REGION'),
			use('API_URL'),
			use('ACCESS_SECRET'),
			use('AWS_ACCOUNT', {
				handWritten: true,
			}),
			use('AUTH_APP_URL'),
			use('APPLE_CLIENT_ID'),
			use('POSTGRES_URL', {
				table: true,
			}),
		])
	})

	it('reads assignments only in a shell or env code block', () => {
		const names = uses.map((found) => found.name)

		expect(names).not.toContain('NOT_IN_A_SHELL_BLOCK')
	})
})

describe('isKnownEnvNameUse', () => {
	const projectOwned = new Set([
		'STRIPE_SECRET_KEY',
	])
	const notEnv = new Set([
		'DATABASE_SERVICE',
	])

	it('passes a catalog name and a project-owned key', () => {
		expect(isKnownEnvNameUse(use('AWS_REGION'), projectOwned, notEnv)).toBe(
			true,
		)
		expect(
			isKnownEnvNameUse(use('STRIPE_SECRET_KEY'), projectOwned, notEnv),
		).toBe(true)
	})

	it('refuses an alias and a name nobody owns', () => {
		expect(isKnownEnvNameUse(use('POSTGRES_URL'), projectOwned, notEnv)).toBe(
			false,
		)
		expect(isKnownEnvNameUse(use('MADE_UP_NAME'), projectOwned, notEnv)).toBe(
			false,
		)
	})

	it('passes a non-env word only where it is a table word', () => {
		const tableWord = use('DATABASE_SERVICE', {
			table: true,
		})

		expect(isKnownEnvNameUse(tableWord, projectOwned, notEnv)).toBe(true)
		expect(
			isKnownEnvNameUse(use('DATABASE_SERVICE'), projectOwned, notEnv),
		).toBe(false)
	})
})

describe('handWrittenCatalogKeys', () => {
	it('flags a catalogued key with a validator of its own, nothing else', () => {
		const catalogued = use('AWS_ACCOUNT', {
			handWritten: true,
		})
		const projectKey = use('STRIPE_SECRET_KEY', {
			handWritten: true,
		})

		expect(
			handWrittenCatalogKeys([
				catalogued,
				projectKey,
				use('AWS_REGION'),
			]),
		).toEqual([
			catalogued,
		])
	})
})

// A package whose docs spell only catalog names, a project-owned key and a
// table word that is not an env name: the spec it registers passes.
const CLEAN_ROOT = mkdtempSync(path.join(tmpdir(), 'env-names-in-docs-clean-'))

mkdirSync(path.join(CLEAN_ROOT, 'src'), {
	recursive: true,
})
writeFileSync(
	path.join(CLEAN_ROOT, 'README.md'),
	[
		"config.get('AWS_REGION')",
		"config.get('STRIPE_SECRET_KEY')",
		'',
		'| Token | Meaning |',
		'| `DATABASE_SERVICE` | a DI token |',
	].join('\n'),
)

afterAll(() => {
	rmSync(CLEAN_ROOT, {
		force: true,
		recursive: true,
	})
})

describeEnvNamesInDocs({
	notEnv: [
		'DATABASE_SERVICE',
	],
	projectOwned: [
		'STRIPE_SECRET_KEY',
	],
	testFileUrl: pathToFileURL(path.join(CLEAN_ROOT, 'src', 'env-names.test.ts'))
		.href,
})
