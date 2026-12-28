import { z } from 'zod'

import { loadEnvFile } from '@/config.env.js'
import type { ConfigSchemaShape } from '@/config.schema.js'

export type ReadEnvironmentOptions<Shape extends ConfigSchemaShape> = {
	/** One zod validator per environment variable; `envSchema(...)` spells them. */
	schema: Shape
	/**
	 * Path of the env file merged under `process.env` (`process.env` wins).
	 * Defaults to `.env`; pass `false` to read `process.env` only.
	 */
	envFilePath?: string | false
}

/** The values `schema` parses the environment into. */
export type ReadEnvironmentValues<Shape extends ConfigSchemaShape> = {
	[Key in keyof Shape]: z.output<Shape[Key]>
}

/**
 * The environment, validated: what `ConfigModule` reads at boot, for a
 * process that has no Nest application — `drizzle.config.ts`, a script.
 *
 * The env file fills in only what the process environment does not set, so a
 * variable a pipeline or a container injects wins over the checkout's `.env`,
 * and a machine without the file reads the environment alone. Every missing
 * or invalid variable is listed in one error.
 *
 * @example
 * ```ts
 * const { DATABASE_URL } = readEnvironment({
 *   envFilePath: '../../.env',
 *   schema: envSchema('DATABASE_URL'),
 * })
 * ```
 */
export function readEnvironment<Shape extends ConfigSchemaShape>(
	options: ReadEnvironmentOptions<Shape>,
): ReadEnvironmentValues<Shape> {
	return validateEnvironment(options, 'readEnvironment')
}

/** {@link readEnvironment}, its error naming `reader`. */
export function validateEnvironment<Shape extends ConfigSchemaShape>(
	options: ReadEnvironmentOptions<Shape>,
	reader: string,
): ReadEnvironmentValues<Shape> {
	const environment =
		options.envFilePath === false
			? {
					...process.env,
				}
			: {
					...loadEnvFile(options.envFilePath ?? '.env'),
					...process.env,
				}
	const result = z.object(options.schema).safeParse(environment)

	if (result.success) {
		return result.data as ReadEnvironmentValues<Shape>
	}

	const details = result.error.issues
		.map((issue) => `${String(issue.path[0] ?? '')}: ${issue.message}`)
		.join(' · ')

	throw new Error(`[${reader}] Invalid environment configuration — ${details}`)
}
