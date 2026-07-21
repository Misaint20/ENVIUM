# Project Blueprint: Envium

## 1. Project Identity
- **Name:** `envium-js`
- **Tagline:** "The Zero-Boilerplate & Type-Safe Environment Manager"
- **Language:** TypeScript (Strict Mode, ES2022)
- **License:** MIT

---

## 2. Goals and Vision

Envium solves the lack of structure in environment variable management in Node.js. Unlike `dotenv`, it not only loads strings but also **segments, validates, types, and protects** the application's configuration.

### Core Principles

1. **Group Segmentation:** Logical organization using `[GROUP]` and `<GROUP>` syntax.
2. **Differential Security:** Immutable in Production, mutable with hot-reload in Development.
3. **Fail-Fast:** Prevents application startup if the environment is invalid per schema.
4. **Single Source of Truth:** The schema auto-generates documentation, type declarations, and .env templates.
5. **Deterministic Resolution:** Grouped values always take priority over flat keys regardless of order.

---

## 3. Technical Architecture (SOLID)

| Module | Principle | Responsibility |
|--------|-----------|---------------|
| **Parser** | **SRP** | Transforms `.env` into hierarchical objects. Supports `[GROUP]`, `<GROUP>`, inline, and block syntax. |
| **Caster** | **SRP** | Converts strings to native types (boolean, number). Rejects Infinity, hex, NaN. |
| **Injector** | **ISP** | Flattens nested env data, merges flat keys into grouped structure, injects via property descriptors. |
| **ProxyFactory** | **SRP** | Creates Proxy objects for structured env access (`env.DATABASE.PORT`). |
| **Strategy** | **OCP/LSP** | Switches behavior between Dev (mutable + watcher) and Prod (immutable) without modifying core. |
| **NativeValidator** | **DIP** | Validates env data against schema (types, required, defaults). |
| **flattening/** | **SRP** | 5 sub-modules: path navigation, merge logic, schema operations, flat alias conversion. |

---

## 4. Directory Structure

```
envium/
├── src/
│   ├── types/
│   │   └── index.ts              # Types: EnvData, SchemaNode, EnvProxy, EnviumConfig, defineSchema, etc.
│   ├── core/
│   │   ├── Parser.ts             # Regex-based .env parser ([GROUP] + <GROUP>)
│   │   ├── Caster.ts             # String-to-native type conversion (boolean, number)
│   │   ├── Injector.ts           # flatten(), unflattenAndMerge(), inject(), createFlatAliases()
│   │   └── ProxyFactory.ts       # createRootProxy(), createNestedProxy(), createEventedProxy()
│   ├── security/
│   │   ├── Strategy.ts           # IStrategy interface
│   │   ├── DevStrategy.ts        # Mutable + fs.watch + debounce + events + destroy()
│   │   └── ProdStrategy.ts       # Immutable (writable=false, configurable=false)
│   ├── validation/
│   │   └── NativeValidator.ts    # Schema validation (types, required, defaults)
│   ├── generators/
│   │   ├── DocGenerator.ts       # ENV_DOCS.md generator
│   │   ├── TypeGen.ts            # envium.d.ts type declarations
│   │   └── ExampleGen.ts         # .env.example with <GROUP> syntax
│   ├── utils/
│   │   ├── flattening/           # 5 SRP sub-modules
│   │   │   ├── path.ts           # inferNestedPath, setNestedValue, getNestedValue, findNestedPath
│   │   │   ├── merge.ts          # mergeFlattAndGrouped
│   │   │   ├── schema.ts         # unflattenFromSchema, addFlatAliasesToData
│   │   │   ├── aliases.ts        # flattenObject, createFlatAliases
│   │   │   └── index.ts          # Public re-exports
│   │   └── envSerializer.ts      # autoGroupEnvData, serializeEnv, serializeFlatEnv
│   ├── index.ts                  # Unified Proxy: envium.init() + envium.X.Y + events
│   └── cli.ts                    # CLI: init, update, gen-docs, gen-assets, check, group, flatten
├── tests/
│   ├── core/                     # Parser, Injector, Caster, ProxyFactory (21 tests)
│   ├── security/                 # DevStrategy, ProdStrategy
│   ├── generators/               # DocGenerator, TypeGen, ExampleGen
│   ├── validation/               # NativeValidator
│   ├── utils/
│   │   └── flattening/           # aliases.test.ts (13 tests)
│   ├── diagnostic/               # Full-flow and conflict detection (excluded from CI)
│   └── ...                       # envSerializer.test.ts (16 tests)
├── vitest.config.ts              # Coverage thresholds: 80/70/85/80
├── coverage/                     # Reports (gitignored)
├── .github/workflows/
│   ├── ci.yml                    # CI on push/PR: typecheck + test:coverage + audit + build
│   └── publish.yml               # CD on release: test:coverage + audit + build + publish
├── tsup.config.ts                # Build ESM + CJS + dts
└── tsconfig.json                 # Strict Mode ES2022
```

---

## 5. API Design

### Helper: `defineSchema()`

```typescript
import { defineSchema } from 'envium-js';

// TypeScript infers literal types automatically (no `as const` needed)
export const schema = defineSchema({
  PORT: { type: 'number', required: true },
  DATABASE: {
    HOST: { type: 'string', required: true },
  }
});
```

### Unified Entry Point

```typescript
import envium from 'envium-js';

// Initialize once at app entry
envium.init({
  schema: {
    PORT: { type: 'number', required: true, default: 3000 },
    DATABASE: {
      HOST: { type: 'string', required: true },
      PORT: { type: 'number', default: 5432 }
    }
  },
  autoGroup: true,      // Groups flat AWS_*, SENTRY_* vars by prefix
  envFiles: ['.env.local']  // Additional env files merged on top of .env
});

// Access anywhere: typed, nested, validated
const port = envium.DATABASE.PORT;
const host = envium.DATABASE.HOST;

// Events
envium.on('change', (event) => console.log('Changed:', event.keys));
envium.onChange(['PORT'], (event) => console.log('PORT changed'));

// Cleanup
envium.destroy();
```

### Key Design Decisions

- `unflattenAndMerge` no longer defaults to `process.env`. The caller (`initialize()`) passes it explicitly only when a schema is provided.
- Grouped values always win over flat keys with the same path (order-independent).
- Flat keys matching a group name (e.g. `SERVER=production`) do not overwrite the group.

---

## 6. Implementation Specifications

### Security Rules
- **Production:** `writable: false, configurable: false` on all injected properties.
- **Development:** `writable: true, configurable: true` + `fs.watch` with 100ms debounce + event emitter.
- **Production inspection:** `console.log(envium)` returns `{}` in prod mode.
- **Readonly enforcement:** `set` trap blocks assignment to `activeMode` and `isInitialized`.
- **Watcher cleanup:** `destroy()` closes watcher, clears debounce timer, removes all listeners.
- **process.env isolation:** `unflattenAndMerge` accepts `processEnv` optionally; the default was removed to prevent system vars from leaking.

### Dynamic Typing
The library exposes a **Proxy** that allows structured access:
```typescript
const { PORT } = envium.DATABASE;  // instead of process.env.DATABASE_PORT
```

Flat alias properties are also added for destructuring:
```typescript
envium.AWS.ACCESS_KEY_ID  // works even if nested path is AWS.ACCESS.KEY.ID
```

### Auto-Group Feature
When `autoGroup: true` is set in dev mode, flat vars with common prefixes are grouped into `<GROUP>` blocks:
```
AWS_ACCESS_KEY_ID=abc      →    <AWS>
AWS_SECRET_ACCESS_KEY=def        ACCESS_KEY_ID=abc
SENTRY_DSN=url                   SECRET_ACCESS_KEY=def
PORT=3000                   →    </AWS>
                                  PORT=3000
```
Groups with fewer than `minGroupSize` (default 2) members stay flat.

### CLI Commands

| Command | Description |
|---------|-------------|
| `npx envium init [--ts]` | Generate config schema from .env |
| `npx envium update [--dry-run]` | Update config from .env changes |
| `npx envium gen-docs` | Generate ENV_DOCS.md |
| `npx envium gen-assets` | Generate .env.example + ENV_DOCS.md |
| `npx envium check` | Validate .env against schema |
| `npx envium group [--min N] [--dry-run]` | Auto-group flat vars by prefix |
| `npx envium flatten [--output PATH] [--stdout]` | Generate flat .env.production |

---

## 7. Conflict Resolution (Fixed)

### Bug 1: Order-dependent flat vs grouped
When both `SERVER_PORT=3000` (flat) and `<SERVER> PORT=8080` (grouped) exist, the result was order-dependent. **Fix:** Separate root flat keys from groups before flattening. Groups always win deterministically.

### Bug 2: Flat key overwrites group
`process.env.SERVER='production'` overwrote the `SERVER` group object. **Fix:** Before setting a value at `exactPath`, check if the target is already an object. If so, skip.

### Bug 3: process.env leaking with no schema
`unflattenAndMerge` defaulted to `process.env`, leaking system vars like `npm_package_name`. **Fix:** Removed the default parameter. The caller passes `process.env` only when a schema is provided.

---

## 8. Quality Standards

### Coverage Thresholds (enforced in CI)

| Metric | Threshold | Actual |
|--------|-----------|--------|
| Statements | 80% | 94.8% |
| Branches | 70% | 88.64% |
| Functions | 85% | 95.23% |
| Lines | 80% | 96.33% |

### CI/CD Pipeline

**`ci.yml`** (on push/PR to main):
1. Checkout + Setup Node 20
2. `npm ci --ignore-scripts` (secure install)
3. `npm audit --severity moderate` (dependency audit)
4. `npm run typecheck` (TypeScript compilation check)
5. `npm run test:coverage` (tests + coverage enforcement)
6. `npm run build` (tsup: ESM + CJS + dts)

**`publish.yml`** (on `release: published`):
1. Checkout + Setup Node 20
2. `npm ci --ignore-scripts` (secure install)
3. `npm audit --severity moderate` (dependency audit)
4. `npm run test:coverage` (tests + coverage enforcement)
5. `npm run build` (tsup: ESM + CJS + dts)
6. `npm publish --access public` (provenance attestation)

---

## 9. Stack and Dependencies
- **Runtime:** Node.js >= 18.0.0
- **Build:** tsup (hybrid CJS/ESM)
- **Test:** vitest 4.x + @vitest/coverage-v8
- **Runtime deps:** Zero (maximum supply-chain security)

---

## 10. Roadmap

### Phase 1: Core Engine
- Parser with group support (`[GROUP]` + `<GROUP>`)
- Caster with strict number regex
- tsup build configuration

### Phase 2: Security and Validation
- Strategy system (Dev/Prod)
- NativeValidator (required, default, type checking)
- process.env locking in prod

### Phase 3: Developer Experience
- CLI (init, update, gen-docs, gen-assets, check)
- Unified `envium` Proxy API (init + access + events)
- fs.watch with debounce + diff + change events
- autoGroup + flatten CLI commands

### Phase 4: Quality and Release
- Coverage thresholds enforced (80/70/85/80)
- CI/CD with npm audit, secure install, provenance
- Conflict resolution (3 bugs fixed)

### Future
- CLI init prompt: allow user to choose between `required: true` and `required: false`

---

## 11. Contribution Guide
1. Parser changes must include tests in `tests/core/Parser.test.ts`.
2. No breaking changes with Node.js LTS.
3. New features must be reflected in generators (DocGenerator, ExampleGen, TypeGen).
4. Code must compile with `tsc --noEmit` (zero errors).
5. All tests must pass: `npm test` (146 tests).
6. Coverage must meet thresholds: `npm run test:coverage`.

---

**Signed:** Misaint Murillo
**Start Date:** March 2026
**Last Updated:** July 2026