/**
 * Helpers for the specs of a package that uses this one.
 *
 * A separate entry point because `describeEnvNamesInDocs` imports `vitest` at
 * module scope: `vitest` is an optional peer, needed only by the code that
 * imports this subpath, and the package's root never loads it.
 *
 * @example
 * ```ts
 * import { describeEnvNamesInDocs } from '@turystack/nestjs-config/testing'
 * ```
 */
export {
	describeEnvNamesInDocs,
	type EnvNamesInDocsOptions,
	type EnvNameUse,
	envNameUsesIn,
	handWrittenCatalogKeys,
	isKnownEnvNameUse,
	packageDocs,
} from '@/testing/env-names-in-docs.js'
