import { z } from 'zod'

import { ENV } from '@/env/env.catalog.js'
import { isStreamEnvName } from '@/env/env.stream.js'

const ORIGIN_PATTERN = /^[A-Z][A-Z0-9_]*_ORIGIN$/

/** The validator of every `<AUDIENCE>_ORIGIN` variable. */
export const ORIGIN_SCHEMA = z.string().url()

/** The env var carrying one client application's origin: `back-office` → `BACK_OFFICE_ORIGIN`. */
export function originEnvName(audience: string): string {
	return `${audience.replaceAll('-', '_').toUpperCase()}_ORIGIN`
}

/**
 * A name is catalogued when it is a key of `ENV`, an `<AUDIENCE>_ORIGIN` or a
 * `STREAM_<TABLE>`.
 */
export function isCatalogued(name: string): boolean {
	const isEnvKey = Object.hasOwn(ENV, name)

	if (isEnvKey) {
		return true
	}

	const isOriginName = ORIGIN_PATTERN.test(name)

	if (isOriginName) {
		return true
	}

	const isStreamName = isStreamEnvName(name)

	return isStreamName
}
