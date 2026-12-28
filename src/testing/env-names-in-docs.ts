import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { ENV_ALIASES } from '@/env/env.aliases.js'
import { ENV } from '@/env/env.catalog.js'
import { isCatalogued } from '@/env/env.origin.js'

/** One env name a doc spells, and where. */
export type EnvNameUse = {
	/** The doc, relative to the package root. */
	doc: string
	name: string
	/** A key written in a schema example with its own validator. */
	handWritten: boolean
	/** Found only as a backticked word in a table row. */
	table: boolean
}

export type EnvNamesInDocsOptions = {
	/**
	 * The spec's `import.meta.url`. Its folder is the package's `src`, and
	 * the folder above it the package root.
	 */
	testFileUrl: string
	/**
	 * Keys a project owns that an example reads (`ARC-TOP-8` lets a project
	 * declare its own keys in its config schema). Never a catalog name or
	 * alias.
	 */
	projectOwned?: readonly string[]
	/**
	 * UPPER_SNAKE words a table row of the docs shows that are not env names:
	 * DI tokens, enum members, protocols. A new one is either an env name —
	 * then it is catalogued — or it joins this list.
	 */
	notEnv?: readonly string[]
}

// A plain walk: `readdirSync({ recursive })` follows the symlinks under
// `node_modules`, and an example that links the package loops forever.
function markdownUnder(directory: string): string[] {
	const directoryExists = existsSync(directory)

	if (!directoryExists) {
		return []
	}

	return readdirSync(directory, {
		withFileTypes: true,
	}).flatMap((entry) => {
		const fullPath = path.join(directory, entry.name)
		const isDirectory = entry.isDirectory()

		if (isDirectory && entry.name !== 'node_modules') {
			return markdownUnder(fullPath)
		}

		const isFile = entry.isFile()

		if (!isFile) {
			return []
		}

		const isMarkdown = entry.name.endsWith('.md')

		return isMarkdown
			? [
					fullPath,
				]
			: []
	})
}

/**
 * The docs of a package: its `README.md` and every `.md` under `src` and
 * `example`.
 */
export function packageDocs(
	packageRoot: string,
	sourceDirectory: string,
): string[] {
	return [
		path.join(packageRoot, 'README.md'),
		...markdownUnder(sourceDirectory),
		...markdownUnder(path.join(packageRoot, 'example')),
	].filter((doc) => existsSync(doc))
}

// Where a doc spells an env name: `<anything>.get('…')` / `.getOrThrow('…')`,
// `process.env.…`, the keys of a `defineConfigSchema({ … })` example and the
// names `envSchema(…)` takes, `KEY=` lines of a shell or env code block, and a
// backticked name in a table row.
const GET = /\.(?:get|getOrThrow)(?:<[^>]*>)?\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g
const PROCESS_ENV =
	/process\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z0-9_]+)['"]\s*\])/g
const SCHEMA = /defineConfigSchema\(\{([\s\S]*?)\n\}\)/g
const SCHEMA_KEY = /^\s*['"]?([A-Z][A-Z0-9_]*)['"]?\s*:/gm
const ENV_SCHEMA = /envSchema\(([^)]*)\)/g
const QUOTED = /['"]([A-Za-z0-9_]+)['"]/g
const FENCE = /^[ \t]*```[ \t]*([\w-]*)/
const SHELL_LANGUAGES = new Set([
	'',
	'bash',
	'dotenv',
	'env',
	'sh',
	'shell',
])
const ASSIGNMENT = /^[ \t]*(?:#[ \t]*)?(?:export[ \t]+)?([A-Z][A-Z0-9_]*)=/gm
const TABLE_ROW = /^[ \t]*\|.*$/gm
const BACKTICKED = /`([A-Z][A-Z0-9_]*)`/g

/**
 * The bodies of the env/shell code blocks, fences paired in order — a regex
 * would pair one block's closing fence with the next one's opening.
 */
function shellBlocks(text: string): string[] {
	const blocks: string[] = []
	let language: string | undefined
	let body: string[] = []

	for (const line of text.split('\n')) {
		const fence = FENCE.exec(line)

		if (!fence) {
			body.push(line)
			continue
		}

		if (language === undefined) {
			language = fence[1]
			body = []
			continue
		}

		const isShellBlock = SHELL_LANGUAGES.has(language)

		if (isShellBlock) {
			blocks.push(body.join('\n'))
		}

		language = undefined
	}

	return blocks
}

/** Every env name one doc spells, in the places listed above. */
export function envNameUsesIn(doc: string, packageRoot: string): EnvNameUse[] {
	const text = readFileSync(doc, 'utf8')
	const relative = path.relative(packageRoot, doc)
	const uses: EnvNameUse[] = []
	const add = (name: string, handWritten = false, table = false) => {
		uses.push({
			doc: relative,
			handWritten,
			name,
			table,
		})
	}

	for (const match of text.matchAll(GET)) {
		add(match[1])
	}

	for (const match of text.matchAll(PROCESS_ENV)) {
		add(match[1] ?? match[2])
	}

	for (const block of text.matchAll(SCHEMA)) {
		for (const match of block[1].matchAll(SCHEMA_KEY)) {
			add(match[1], true)
		}

		for (const call of block[1].matchAll(ENV_SCHEMA)) {
			for (const match of call[1].matchAll(QUOTED)) {
				add(match[1])
			}
		}
	}

	for (const block of shellBlocks(text)) {
		for (const match of block.matchAll(ASSIGNMENT)) {
			add(match[1])
		}
	}

	for (const row of text.matchAll(TABLE_ROW)) {
		for (const match of row[0].matchAll(BACKTICKED)) {
			add(match[1], false, true)
		}
	}

	return uses
}

/**
 * Whether one use spells a name the catalog or the project owns. An alias
 * never passes; a table word listed as not an env name always does.
 */
export function isKnownEnvNameUse(
	use: EnvNameUse,
	projectOwned: ReadonlySet<string>,
	notEnv: ReadonlySet<string>,
): boolean {
	const isAlias = ENV_ALIASES[use.name] !== undefined

	if (isAlias) {
		return false
	}

	if (use.table) {
		const isNotEnv = notEnv.has(use.name)

		if (isNotEnv) {
			return true
		}
	}

	let isKnownName = isCatalogued(use.name)

	if (!isKnownName) {
		isKnownName = projectOwned.has(use.name)
	}

	return isKnownName
}

/** The uses that give a catalogued key a validator of their own. */
export function handWrittenCatalogKeys(
	uses: readonly EnvNameUse[],
): EnvNameUse[] {
	return uses.filter((use) => {
		if (!use.handWritten) {
			return false
		}

		const isCatalogKey = Object.hasOwn(ENV, use.name)

		return isCatalogKey
	})
}

/**
 * The spec every package runs on its own docs: each env name they spell —
 * in a `.get('…')`, `process.env`, a `defineConfigSchema` example, an env
 * code block or a table row — is a catalog name (or one the project owns),
 * never an alias, and no example gives a catalogued key a hand-written
 * validator.
 *
 * @example
 * ```ts
 * // src/env-names.test.ts
 * import { describeEnvNamesInDocs } from '@turystack/nestjs-config/testing'
 *
 * describeEnvNamesInDocs({
 *   notEnv: ['DATABASE_SERVICE'],
 *   testFileUrl: import.meta.url,
 * })
 * ```
 */
export function describeEnvNamesInDocs(options: EnvNamesInDocsOptions): void {
	const sourceDirectory = path.dirname(fileURLToPath(options.testFileUrl))
	const packageRoot = path.join(sourceDirectory, '..')
	const projectOwned = new Set(options.projectOwned ?? [])
	const notEnv = new Set(options.notEnv ?? [])
	const docs = packageDocs(packageRoot, sourceDirectory)
	const uses = docs.flatMap((doc) => envNameUsesIn(doc, packageRoot))

	describe('env names in the docs', () => {
		it('reads the docs', () => {
			expect(docs.length).toBeGreaterThan(0)
		})

		it.each(
			uses.map((use) => [
				use.name,
				use.doc,
				use,
			]),
		)('%s (%s) is a catalog name', (_name, _doc, use) => {
			expect(ENV_ALIASES[use.name]).toBeUndefined()
			expect(isKnownEnvNameUse(use, projectOwned, notEnv)).toBe(true)
		})

		it('takes catalogued keys from envSchema, never a hand-written validator', () => {
			expect(handWrittenCatalogKeys(uses)).toEqual([])
		})

		it('keeps project-owned keys and non-env words out of the catalog', () => {
			for (const name of [
				...projectOwned,
				...notEnv,
			]) {
				expect(isCatalogued(name)).toBe(false)
				expect(ENV_ALIASES[name]).toBeUndefined()
			}
		})
	})
}
