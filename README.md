<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/nestjs-config</h1>
  <p>Typed environment variables for NestJS, validated with Zod before the app starts.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/nestjs-config"><img src="https://img.shields.io/npm/v/@turystack/nestjs-config" alt="npm version" /></a>
    <a href="https://github.com/turystack/nestjs-config/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/nestjs-config/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/nestjs-config/actions/workflows/tests.yml"><img src="https://github.com/turystack/nestjs-config/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/nestjs-config/actions/workflows/build.yml"><img src="https://github.com/turystack/nestjs-config/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/nestjs-config/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/nestjs-config/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/nestjs-config">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/nestjs-config">npm</a> ·
    <a href="https://github.com/turystack/nestjs-config/issues">Issues</a>
  </p>
</div>

## What it solves

Schema-first typed configuration for NestJS: zod-validated process.env with a fully typed get().

- **Fails at boot, not later:** every missing or invalid variable is listed at once.
- **A typed `get()`:** the name completes, and the value has the type of its schema.
- **A catalogue of common variables:** `envSchema` brings their validators by name.

## Installation

```bash
pnpm add @turystack/nestjs-config
```

### Peer dependencies

The host application provides these:

```bash
pnpm add @nestjs/common reflect-metadata zod
```

## Example

```ts
import { Injectable, Module } from '@nestjs/common'
import {
  ConfigModule,
  ConfigService,
  defineConfigSchema,
  envSchema,
} from '@turystack/nestjs-config'
import { z } from 'zod'

const configSchema = defineConfigSchema({
  ...envSchema('DATABASE_URL'),
  MAX_ITEMS: z.coerce.number().default(50),
})

declare module '@turystack/nestjs-config' {
  interface ConfigSchemaRegistry {
    schema: typeof configSchema
  }
}

@Injectable()
export class OrderService {
  constructor(private readonly config: ConfigService) {}

  limit(): number {
    return this.config.get('MAX_ITEMS')
  }
}

@Module({
  imports: [ConfigModule.register({ schema: configSchema })],
  providers: [OrderService],
})
export class AppModule {}
```

## Architecture

`defineConfigSchema` also records, for the project's architecture document,
every variable the schema declares: its name, whether the catalogue knows it,
whether it is a secret (an SSM SecureString; `null` outside the catalogue),
whether the app boots without it, and the catalogue's one-line description.
Never a value: nothing reads `process.env`, and no default or example leaves
the schema.

```ts
import { describeArchitecture } from '@turystack/nestjs-config/architecture'

describeArchitecture() // [{ section: 'config', items: [{ id: 'DATABASE_URL', secret: true, … }] }]
```

Only what the app imports when it boots is recorded: a schema no module
imports never runs its `defineConfigSchema`, and stays out of the document.
The record lives on `globalThis` (`Symbol.for('@turystack/nestjs-config:architecture')`),
so a second copy of the package reads what the app's copy wrote.

## Documentation

Options, API reference and examples:

**https://tury.dev/libs/nestjs-config**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

## License

[MIT](https://github.com/turystack/nestjs-config/blob/main/LICENSE) © Turystack
