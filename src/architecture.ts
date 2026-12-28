import type { ZodType } from 'zod'

import { ENV } from '@/env/env.catalog.js'
import { isCatalogued } from '@/env/env.origin.js'

/**
 * What the config schema declares, as plain data for the project's
 * architecture document: every variable an app reads, whether the
 * catalogue knows it, whether it is a secret (an SSM SecureString) and
 * whether the app boots without it. Never a value: nothing here reads
 * `process.env`, and no default or example leaves the schema.
 *
 * `defineConfigSchema` records each schema it is given. Only what the app
 * imports when it boots is recorded — a schema no module imports never runs
 * its `defineConfigSchema`, and stays out.
 */

/** Where the collector runs: the app's folder and the repository root. */
export type ArchitectureContext = {
	appDir?: string
	root?: string
}

export type ArchitectureItem = {
	id: string
} & Record<string, unknown>

export type ArchitectureSection = {
	section: string
	source: string
	version: 1
	items: ArchitectureItem[]
	meta?: Record<string, unknown>
}

/** One variable of a config schema. */
export type ConfigArchitectureVariable = {
	/** The variable's name. */
	id: string
	/** A key of the catalogue, an `<AUDIENCE>_ORIGIN` or a `STREAM_<TABLE>`. */
	catalogued: boolean
	/** The catalogue's one line, when it has the name. */
	description?: string
	/** The app boots without it: the validator accepts `undefined`. */
	optional: boolean
	/** Stored as an SSM SecureString; `null` outside the catalogue. */
	secret: boolean | null
}

const SOURCE = '@turystack/nestjs-config'

type ConfigArchitectureRegistry = {
	variables: Map<string, ConfigArchitectureVariable>
}

const REGISTRY = Symbol.for('@turystack/nestjs-config:architecture')

/**
 * On `globalThis` under a `Symbol.for` key: the collector may import a
 * second copy of this package, and it must read what the app's copy wrote.
 */
function registry(): ConfigArchitectureRegistry {
	const scope = globalThis as Record<
		symbol,
		ConfigArchitectureRegistry | undefined
	>
	scope[REGISTRY] ??= {
		variables: new Map(),
	}
	return scope[REGISTRY]
}

function acceptsUndefined(schema: ZodType): boolean {
	try {
		return schema.safeParse(undefined).success
	} catch {
		return false
	}
}

function variableOf(name: string, schema: ZodType): ConfigArchitectureVariable {
	const entry = Object.hasOwn(ENV, name)
		? (
				ENV as Record<
					string,
					{
						description: string
						secret: boolean
					}
				>
			)[name]
		: undefined
	const catalogued = isCatalogued(name)
	return {
		catalogued,
		id: name,
		optional: acceptsUndefined(schema),
		// A pattern name (`<AUDIENCE>_ORIGIN`, `STREAM_<TABLE>`) is a URL or an
		// SSM key, never a secret.
		secret: entry ? entry.secret : catalogued ? false : null,
		...(entry && {
			description: entry.description,
		}),
	}
}

/** Records a schema's variables. Never throws: a summary is not worth a boot. */
export function recordConfigSchema(schema: Record<string, ZodType>): void {
	try {
		const { variables } = registry()
		for (const [name, validator] of Object.entries(schema)) {
			variables.set(name, variableOf(name, validator))
		}
	} catch {
		// The schema is still returned; only the summary is lost.
	}
}

/** The `config` section: every variable the imported schemas declare, by name. */
export function describeArchitecture(
	_context: ArchitectureContext = {},
): ArchitectureSection[] {
	const items = [
		...registry().variables.values(),
	]
		.map((variable) => ({
			...variable,
		}))
		.sort((left, right) => left.id.localeCompare(right.id))
	if (items.length === 0) {
		return []
	}
	return [
		{
			items,
			section: 'config',
			source: SOURCE,
			version: 1,
		},
	]
}

/** Alias of {@link describeArchitecture}. */
export const describeConfigArchitecture = describeArchitecture

/** Empties the registry — for tests. */
export function clearConfigArchitecture(): void {
	registry().variables.clear()
}
