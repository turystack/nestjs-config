import { type DynamicModule, Module } from '@nestjs/common'

import { validateEnvironment } from '@/config.read.js'
import { ConfigService } from '@/config.service.js'
import type { ConfigModuleOptions } from '@/config.types.js'

@Module({})
export class ConfigModule {
	/**
	 * Registers the typed configuration globally. Register it once in the root
	 * module: the environment (`.env` file merged under `process.env`) is parsed
	 * against the schema at boot and the application fails fast with every
	 * missing/invalid variable listed at once.
	 */
	static register(options: ConfigModuleOptions): DynamicModule {
		return {
			exports: [
				ConfigService,
			],
			global: true,
			module: ConfigModule,
			providers: [
				{
					provide: ConfigService,
					useFactory: () =>
						new ConfigService(validateEnvironment(options, 'ConfigModule')),
				},
			],
		}
	}
}
