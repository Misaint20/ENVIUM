# 🌍 Envium

> **The Zero-Boilerplate & Type-Safe Environment Manager.**

Envium is the modern solution for Node.js environment variable management. Unlike traditional tools like `dotenv` that merely load loose strings, Envium **segments, validates, strictly types, and protects** your application's configuration powered by SOLID principles and robust Developer Experience (DX). It also provides **event-driven watch functionality** and **flat destructuring support** for hot-reloading in development.

[![CI](https://img.shields.io/github/actions/workflow/status/Misaint20/ENVIUM/ci.yml?style=for-the-badge&label=CI&color=6366F1)](https://github.com/Misaint20/ENVIUM/actions/workflows/ci.yml)
[![Publish](https://img.shields.io/github/actions/workflow/status/Misaint20/ENVIUM/publish.yml?style=for-the-badge&label=Publish&color=0A66C2)](https://github.com/Misaint20/ENVIUM/actions/workflows/publish.yml)
[![coverage](https://img.shields.io/badge/coverage-95.5%25-22C55E?style=for-the-badge)](https://github.com/Misaint20/ENVIUM/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/envium-js?color=6366F1&style=for-the-badge)](https://www.npmjs.com/package/envium-js)
[![npm downloads](https://img.shields.io/npm/dm/envium-js?color=0A66C2&style=for-the-badge)](https://www.npmjs.com/package/envium-js)
[![license](https://img.shields.io/github/license/misaint20/envium?color=FF7F50&style=for-the-badge)](https://github.com/Misaint20/ENVIUM/blob/main/LICENSE)

---

## 🚀 Features

- **📂 Group Segmentation:** Organize logically using `[GROUP]` or `<GROUP>` syntax natively inside your `.env` files.
- **🛡️ Differential Security:** Production proxies reject `set`/`delete`/`defineProperty` at every nesting level, while development keeps mutable snapshots and **Hot-Reloading** (`fs.watch` with 100ms debounce).
- **🛑 Fail-Fast Validation:** Automatically checks runtime variables against a schema. The system prevents app execution if any required variable is missing or mismatched.
- **🪄 Real TypeScript Autocomplete:** `createEnvium({ schema })` returns a fully inferred proxy (`env.SERVER.PORT`), including optional fields, `FlatKeys` for change listeners and a `ReadonlyEnv` type for production.
- **🔒 Safe by Construction:** Prototype-polluting keys are rejected, numbers that would lose precision stay strings, production writes throw at every nesting level, and secrets are redacted from `toJSON`/`JSON.stringify` output. `console.log`/`util.inspect` are not a redaction boundary.
- **🔄 Flat Destructuring:** Destructure environment variables using flat keys within groups (e.g. `const { ACCESS_KEY_ID } = env.AWS;`) alongside nested access.
- **📐 Flat Aliases:** 3+-level deep nested fields get automatic flat alias keys inside their group (e.g. `env.AWS.ACCESS_KEY_ID` mirrors `env.AWS.ACCESS.KEY.ID`).
- **☁️ Cloud Deployments Compatible:** Unflattening engine maps flat CI/CD variables (like `DATABASE_PORT=5432` from Vercel or AWS) into grouped `env.DATABASE.PORT` without changing code.
- **🔄 Auto-Group (CLI):** Groups flat env vars by prefix (e.g. `AWS_*` → `<AWS>`) with `npx envium group [--write]`; it previews by default.
- **🛠️ Automated CLI DX:** Integrated CLI for generating `.env.example`, Markdown documentation, validation hooks, grouping, and flattening.

---

## 📦 Installation

```bash
npm install envium-js
# or using pnpm
pnpm add envium-js
```

---

## 💡 Quick Start

### 1. Define your `.env`

Group your variables with `[GROUP]` or `<GROUP>` syntax:

```env
NODE_ENV=development

<SERVER>
PORT=3000
DEBUG=true

[DATABASE]
HOST=localhost
USER=admin
[/DATABASE]
```

Both `[GROUP]` and `<GROUP>` are supported. Closing tags are optional.

### 2. Configure your Schema

```typescript
// envium.config.ts
import { defineSchema } from 'envium-js';

export const schema = defineSchema({
  SERVER: {
    PORT: { type: 'number', required: true, default: 8080 },
    DEBUG: { type: 'boolean' }
  },
  DATABASE: {
    HOST: { type: 'string', required: true },
    USER: { type: 'string' }
  }
});
```

Or generate it automatically: `npx envium init --ts`

### 3. Initialize Envium

```typescript
import { createEnvium } from 'envium-js';
import { schema } from './envium.config';

// Typed factory: env.SERVER.PORT is inferred as number
export const env = createEnvium({
  schema,
  watch: process.env.NODE_ENV !== 'production'
});
```

Prefer the singleton? Augment `EnviumSchema` once and `envium` autocompletes too:

```typescript
declare module 'envium-js' {
  interface EnviumSchema {
    SERVER: { PORT: { type: 'number'; required: true } };
  }
}
```

### 4. Use anywhere

After initialization, import `envium` anywhere. Node.js module caching ensures the singleton is shared:

```typescript
import { env } from './env';

const connection = createConnection({
  host: env.DATABASE.HOST,
  port: env.SERVER.PORT
});
```

### 5. Destructuring

```typescript
// Flat destructuring from groups
const { ENDPOINT, REGION, ACCESS_KEY_ID } = envium.AWS;

// Nested destructuring
const { ENDPOINT, REGION, ACCESS: { KEY: { ID } } } = envium.AWS;

// Flat alias (3+ levels deep automatically mirrored)
envium.AWS.ACCESS.KEY.ID    // nested access
envium.AWS.ACCESS_KEY_ID    // flat alias (auto-created)
```

---

## 🎛️ Unified Proxy API

Envium exposes a unified **proxy object** that serves as both the config container and the API surface:

```typescript
import { envium } from 'envium-js';
// or shorthand:
import { env } from 'envium-js'; // backward-compatible alias
```

### Methods

| Method | Description |
|--------|-------------|
| `envium.init(config?)` | Initialize with optional `EnviumConfig` |
| `envium.on(event, listener)` | Subscribe to events (`'change'`, `'reload'`) |
| `envium.off(event, listener?)` | Unsubscribe from events |
| `envium.emit(event, data?)` | Emit custom events |
| `envium.onChange(keys, listener)` | Listen for specific key changes (supports partial match) |
| `envium.destroy()` | Cleanup: close `fs.watch`, remove listeners, reset state |

### Read-only Properties

| Property | Type | Description |
|----------|------|-------------|
| `envium.activeMode` | `'development' \| 'production'` | Current security strategy mode |
| `envium.isInitialized` | `boolean` | Whether `init()` has been called |
| `envium.env` | `any` | Reference to self for ergonomic access |

> Attempting to assign `envium.activeMode` or `envium.isInitialized` throws `TypeError: Cannot assign to read-only property`.

### Configuration

```typescript
interface EnviumConfig<T> {
  path?: string;                  // .env path (default: '.env')
  mode?: 'development' | 'production';
  watch?: boolean;                // Dev watcher (default: true)
  schema?: T;                     // Enables inference and validation
  envFiles?: string[];            // Extra files merged on top of the base file
  processEnv?: 'read' | 'write' | 'none'; // default: 'none'
  autocast?: 'all' | 'schema' | 'none';   // default: 'schema'
  onDuplicate?: 'error' | 'warn' | 'last';// default: 'warn'
  redact?: RegExp | string[] | ((key: string) => boolean);
  limits?: Partial<ParseLimits>;  // file/line/variable/depth caps
  readonly?: boolean;             // Accepted; annotate ReadonlyEnv for compile-time readonly
  logger?: Partial<EnviumLogger>; // silent in production by default
  /** @deprecated Use `npx envium group --write` instead. */
  autoGroup?: boolean;
}
```

`autocast: 'schema'` (the default) keeps fields declared as `string` as strings, even when the value looks numeric. Use `'all'` for legacy auto-casting and `'none'` to keep every raw value as a string.

### Events

```typescript
// Listen for specific key changes (supports partial match)
envium.onChange(['PORT', 'SERVER'], (event) => {
  console.log(`Changed: ${event.keys.join(', ')}`);
  // event.keys    -> Array of changed flat keys
  // event.changes -> { old, new } per key
  // event.data    -> Fully updated environment tree
});

// Listen to all changes
envium.on('change', (event) => {
  console.log('Configuration changed:', event.keys);
});

// Cleanup
envium.destroy(); // Closes watcher, removes all listeners, resets state
```

---

## ⚡ Hot-Reload Engine

In development mode, Envium watches your `.env` file for changes using `fs.watch` with a **100ms debounce** to coalesce multiple save events into a single reload.

When a change is detected:

1. The file is re-parsed, re-validated against the schema, and re-merged with `process.env`
2. The new state is **deep-cloned** using `structuredClone` (native Node.js API) — replacing the old shallow `{ ...obj }` spread that could miss nested mutations
3. The diff is computed using `isDeepStrictEqual` from `node:util` — replacing the old `JSON.stringify` hack that couldn't detect `undefined`, `NaN`, or objects with `Date`/`Map`/`Set` values
4. If changes are detected, a `change` event is emitted with `{ keys, changes, data }` — but only for keys that actually changed

```typescript
envium.on('change', (event) => {
  // event.keys    -> keys that changed (only real modifications)
  // event.changes -> { old, new } per key (deep-compared)
  // event.data    -> fully updated, deep-cloned state
});
```

This ensures **zero false positives** — hitting "Save" without edits doesn't trigger anything — and **accurate diffs** even for complex nested structures.

---

## 🛡️ Security: process.env Isolation

`processEnv` defaults to `'none'` in v2:

- **`'none'` (default):** Envium neither reads nor writes `process.env`. Nothing leaks into child processes.
- **`'read'`:** `process.env` overrides the parsed `.env` (useful for CI/CD dashboards) without writing anything back.
- **`'write'`:** also injects the parsed tree into `process.env`. Flat aliases are only written in development, never in production.

Production data is only reachable through immutable proxies: any assignment, `defineProperty` or `delete` throws `TypeError`, at the root or inside a group. `AUTH.TOKEN` and similar keys are redacted as `***` in `toJSON`/`JSON.stringify(env)`; `console.log`/`util.inspect` are not a redaction boundary, so never log the proxy. Use `env.reveal('AUTH.TOKEN')` when the raw value is genuinely required.

---

## 📁 Multi-Environment File Support

Envium can load and merge multiple `.env` files on top of your base configuration, enabling **environment-specific overrides** without duplicating your entire `.env`.

### How it works

Files are loaded **after** the base `.env` and merged using deep-merge: scalar values are overridden, nested objects are merged recursively. The merge happens **before** schema validation, so all overrides are validated together.

### Auto-detection (default)

When `envFiles` is not specified, Envium auto-detects the file based on the active mode:

| Mode | Auto-detected file | Use case |
|------|-------------------|----------|
| `development` (default) | `.env.local` | Local overrides not committed to git |
| `production` | `.env.production` | Production-specific values injected by CI/CD |

**Example — Development setup:**

```env
# .env (committed to git)
PORT=3000
DATABASE_HOST=localhost

# .env.local (gitignored — local overrides)
PORT=4000
```

```typescript
import { envium } from 'envium-js';

// Auto-loads .env.local in dev mode
envium.init();

console.log(envium.PORT);          // 4000 (overridden by .env.local)
console.log(envium.DATABASE_HOST); // 'localhost' (from base .env)
```

### Custom envFiles array

Explicitly specify which files to load. This **replaces** auto-detection:

```typescript
// Explicit files — no auto-detection
envium.init({
  envFiles: ['.env.staging', '.env.local']
});
```

Order matters — **later files override earlier ones**:

```text
.env (base)  ←  .env.staging  ←  .env.local (wins)
```

### Disable additional files

Pass an empty array to skip additional files entirely:

```typescript
envium.init({
  envFiles: []  // No extra files, even if .env.local exists
});
```

### Merge behavior with groups

Additional files support the same `<GROUP>` syntax as the base `.env`. Values within groups are deep-merged:

```env
# .env (base)
<SERVER>
PORT=3000
DEBUG=true
</SERVER>

# .env.local (override)
<SERVER>
PORT=8080
</SERVER>
```

```typescript
envium.SERVER.PORT   // 8080 (overridden)
envium.SERVER.DEBUG  // true (preserved from base)
```

### Merge order summary

```text
1. Base .env file (config.path or '.env')
2. Auto-detected file (.env.local in dev / .env.production in prod)  ← skipped if envFiles is set
3. Custom envFiles[] in declaration order                            ← only if envFiles is set
     │
     ▼
Deep-merged → Schema validated → Proxy created
```

Files that don't exist are silently skipped. Parse errors log a warning without crashing.

---

## ☁️ Production Native Unflattening

On platforms like **Vercel**, **Railway**, or **AWS**, `.env` files with `[GROUP]` syntax aren't possible (dashboards only support flat `KEY=VALUE` lists).

Envium handles this transparently:

```text
# Deploy dashboard flat variables
SERVER_PORT=80
DATABASE_HOST=mongodb://production
```

Envium detects `SERVER_PORT` and maps it to `envium.SERVER.PORT`. Your application code remains unchanged.

> **Conflict resolution:** When both a flat key (`SERVER_PORT=3000`) and a grouped key (`SERVER.PORT=8080`) exist, the **group always wins** deterministically — regardless of declaration order.

---

## 🧑‍💻 CLI Commands

```bash
# Generate initial config schema from .env
npx envium init [--ts]

# Regenerate the config from .env (preview unless --write)
npx envium update [--write]

# Generate Markdown documentation
npx envium gen-docs

# Generate .env.example + documentation
npx envium gen-assets

# Generate envium.d.ts augmentations
npx envium gen-types

# Validate .env against schema
npx envium check

# Auto-group flat env vars by prefix (preview unless --write)
npx envium group [--min 2] [--write]

# Flatten grouped .env for cloud deployment
npx envium flatten [--output path] [--stdout]

# Help and version
npx envium --help
npx envium --version
```

Destructive commands preview without values by default, write atomically, keep a `.env.bak` copy, refuse paths outside the project and never print secret values (except the explicit `flatten --stdout`).

---

## 📤 Exported Types

```typescript
import type {
  Envium,           // InferSchema<T> & EnviumApi<T>
  ReadonlyEnv,      // DeepReadonly<InferSchema<T>> & EnviumApi<T>
  EnviumConfig,     // Configuration options
  EnviumLogger,
  EnviumSchema,     // Module augmentation point
  FlatKeys,         // 'SERVER_PORT' | ... for onChange
  InferSchema,      // Infers TS types from schema
  InferType,
  DeepReadonly,
  SchemaNode,
  FieldSpec,        // Discriminated: default must match type
  EnvData, EnvValue, EnvGroup, EnvChanges,
  ParseResult, ParseMetadata, ParseLimits, ParseOptions,
} from 'envium-js';

import { defineSchema, createEnvium, EnviumError } from 'envium-js';
```

---

## 📊 Quality & Coverage

| Metric | Threshold |
|--------|-----------|
| Statements | ≥ 90% |
| Branches | ≥ 85% |
| Functions | ≥ 90% |
| Lines | ≥ 90% |

CI runs on Node 20/22/24 and enforces typechecking, coverage, `npm audit` (high), `npm audit signatures`, `publint`, `arethetypeswrong`, a CJS/ESM/CLI smoke test and a tarball inspection on every push and release.

---

## 🔧 Development

```bash
npm run build          # tsup: ESM + CJS + types (Node 20 target)
npm test               # Run tests
npm run test:coverage  # Tests + enforced coverage thresholds
npm run typecheck      # src + compile-time inference fixtures
npm run bench          # init/read benchmark with budgets
npm run smoke          # Loads dist CJS, ESM and the CLI
npm run check:package  # publint + arethetypeswrong
```

Requires Node.js 20 or newer. Runtime dependencies: zero.

Measured with `npm run bench` on Node 25 (macOS arm64); budgets fail the run when exceeded:

| Scenario | Measured | Budget |
|----------|----------|--------|
| `init` with 100 vars | ~0.6 ms | — |
| `init` with 1,000 vars | ~1.9 ms | ≤ 50 ms |
| `init` with 10,000 vars | ~10.9 ms | — |
| 1M flat reads | ~0.15 µs/read | ≤ 3× plain object |
| Packed tarball | 49.1 kB | ≤ 100 kB |

---

## 🤝 Contributing

Contributions are welcome! Envium follows SOLID principles and aims for a clean, modular architecture.

### Getting Started

1. Fork the repo and clone your fork
2. Install dependencies: `npm ci`
3. Run tests: `npm test`
4. Run typecheck: `npm run typecheck`

### Guidelines

- **Architecture:** Each module should have a single responsibility (SRP). New features should extend existing interfaces (OCP), not modify them.
- **Dependencies:** Zero runtime dependencies is a hard requirement. PRs introducing external npm packages will be rejected unless exceptional.
- **Testing:** All new code must have tests. Coverage thresholds are enforced in CI (statements ≥ 90%, branches ≥ 85%, functions ≥ 90%, lines ≥ 90%). Run `npm run test:coverage` before submitting.
- **TypeScript:** Strict mode enabled. No `any` unless absolutely necessary. All public APIs must have typed signatures.
- **Commit style:** Conventional commits preferred (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
- **PR scope:** Keep PRs focused. If you're fixing multiple unrelated issues, open separate PRs.

### Project Structure

```
src/
├── config/        # File discovery, limits and merge
├── core/          # Parser, Caster, Injector, ProxyFactory
├── runtime/       # createEnvium, API proxy, hot reload
├── security/      # DevStrategy, ProdStrategy (IStrategy)
├── validation/    # NativeValidator
├── generators/    # DocGenerator, TypeGen, ExampleGen
├── cli/           # CLI command implementations
├── utils/         # safeObject, redact, fsSafe, flattening, serializer
├── errors.ts      # Typed, coded errors
├── logger.ts      # Silent/console loggers
├── limits.ts      # Parser limits
├── index.ts       # Typed singleton and public exports
└── cli.ts         # CLI entry point
```

---

## 📄 License

MIT © Misaint Murillo