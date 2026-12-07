# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-03

### Breaking changes

- **Node.js 20+** is required (`engines`); Node 18 is no longer supported.
- **`processEnv` defaults to `'none'`.** Values are no longer copied to `process.env` unless you opt in with `'read'` or `'write'`.
- **Production snapshots are read-only at every level.** `set`, `delete`, `defineProperty` and prototype changes throw `TypeError` through the proxy. Development keeps mutable snapshots and hot reload.
- **Stricter parsing:** keys and groups must match `[A-Za-z_][A-Za-z0-9_]*`; `__proto__`, `constructor` and `prototype` are rejected; unbalanced quotes, control characters, files over 1 MiB, more than 10,000 variables and schemas deeper than 64 levels fail with coded errors.
- **Casting preserves identifiers:** integers over 15 digits, values over `Number.MAX_SAFE_INTEGER` and zero-padded IDs stay strings instead of becoming lossy numbers or `Infinity`. `autocast` defaults to `'schema'`.
- **`autoGroup` no longer rewrites files;** use `npx envium group --write`. CLI destructive commands preview by default.
- **`ParseMetadata.keySourceMap` removed** (it was built but never consumed).

### Added

- `createEnvium<T>(config)` factory returning `InferSchema<T> & EnviumApi<T>`, with `EnviumSchema` augmentation for the singleton.
- Discriminated `FieldSpec` union so `default` must match `type`; `FlatKeys` for `onChange('SERVER_PORT')`; typed `change`/`reload` events; exported `ReadonlyEnv`/`DeepReadonly`.
- Coded error hierarchy: `EnviumError`, `EnviumParseError`, `EnviumValidationError`, `EnviumConfigError`, `EnviumSecurityError` (`code`, `path`, `line`, `cause`).
- `processEnv: 'read' | 'write' | 'none'`, `logger`, `redact`, `autocast: 'all' | 'schema' | 'none'`, `onDuplicate`, `limits` and `readonly` options.
- Secret redaction by default in `toJSON`/`JSON.stringify` and error messages; `console.log`/`inspect` are not a redaction boundary. Explicit `reveal(key)` for raw values.
- Safe object helpers (`safeSet`, `safeGet`, `safeDelete`, `deepFreeze`), atomic CLI writes (`0o600`, `.bak`, symlink refusal) and path containment.
- Real benchmarks (`bench/`) with budgets, smoke tests for CJS/ESM/CLI, package metadata checks (`publint`, `arethetypeswrong`) and provenance publishing via OIDC.

### Changed

- Split `index.ts` into `config/`, `runtime/`, `cli/`, `logger.ts`, `errors.ts` and `limits.ts`; proxies are cached with `WeakMap` and schema lookups use a precomputed `Map`.
- CLI gained `--help`/`--version`, previews by default, `gen-assets`, `gen-types`, TS config support and documented exit codes.
- Build targets Node 20, omits source maps, minifies only the CLI and publishes types first in `exports`.
- Tarball is ~49 kB; runtime dependencies remain zero.

### Security

- Prototype-pollution PoCs (`__proto__`, `constructor`, `prototype`) now fail closed for keys, groups, schemas and `envFiles`.
- No aliases are written to `process.env` in production; development aliases are opt-in through `processEnv: 'write'`.
- Test suite grew to 230 tests, including adversarial parsing, immutability, redaction and CLI filesystem tests. Coverage: statements 91.5%, branches 86.9%, functions 93.4%, lines 95.5%.

## [1.2.0] - 2026-07-20

### Added

#### Features
- **API unificada `envium`:** Proxy único como entry point (`envium.init()`, `envium.X.Y`, `envium.on()`, `envium.destroy()`). `env` e `init` como backward-compat.
- **Sintaxis `<GROUP>`:** Formato XML-like junto al existente `[GROUP]`. Closing tags opcionales (`</GROUP>` / `[/GROUP]`).
- **autoGroup config:** `config.autoGroup` agrupa vars planas por prefijo (ej. `AWS_*` → `<AWS>`) automáticamente en dev.
- **CLI `group`:** `npx envium group [--min 2] [--dry-run]` para auto-grouping manual.
- **CLI `flatten`:** `npx envium flatten [--output .env.production] [--stdout]` para generar .env plano compatible con deploys cloud.
- **Flat aliases:** Campos 3+ niveles anidados obtienen automáticamente keys planas dentro de su grupo (`env.AWS.ACCESS_KEY_ID` = `env.AWS.ACCESS.KEY.ID`).
- **Propiedades readonly en proxy:** `envium.activeMode` e `envium.isInitialized` con `set` trap que bloquea asignación.
- **14 tipos públicos exportados:** `EnvData`, `EnvValue`, `EnvGroup`, `EnvChanges`, `EnvProxy`, `EnviumConfig`, `SchemaNode`, `FieldSpec`, `FieldDefinition`, `FieldType`, `ParseResult`, `ParseMetadata`, `InferSchema`, `SchemaField`.
- **Multi-env file support:** `config.envFiles[]` para cargar `.env.local`, `.env.production` u otros archivos adicionales con deep-merge. Auto-detección por modo (`.env.local` en dev, `.env.production` en prod).
- **defineSchema helper:** `defineSchema({...})` infiere tipos literales sin `as const`.
- **Symbol.toPrimitive:** `String(envium)` retorna estado de inicialización; `Number(envium)` retorna `NaN`.

#### Security & Reliability
- **process.env isolation:** `unflattenAndMerge` ya no accede a `process.env` por defecto. El caller controla qué se pasa. Sin schema: no se pasa nada. Con schema: solo `init()` lo pasa explícitamente.
- **`destroy()` method:** Cierra `fs.watch`, limpia timers, remueve todos los listeners. Sin memory leaks.
- **Debounce de 100ms:** Agrupa eventos múltiples de `fs.watch` al guardar archivo.
- **`structuredClone` + `isDeepStrictEqual`:** Reemplaza `JSON.stringify` hack para diff. Deep clone en lugar de shallow spread. Zero falsos positivos.
- **Caster validado:** Regex estricto rechaza `Infinity`, hex (`0x1A`), notación científica (`1e999`), binario, octal, `NaN`.
- **CI/CD hardening:** Publicación solo en releases (`release:published`). `npm ci --ignore-scripts`. `npm audit --severity moderate`.

#### Testing & Quality
- **Cobertura obligatoria:** `vitest --coverage` con thresholds (stmts ≥80%, branches ≥70%, funcs ≥85%, lines ≥80%).
- **146 tests** (eran 34): +20 ProxyFactory, +12 aliases, +17 schema.ts (51% → 100%), +16 envSerializer, +6 conflictos diagnósticos, +20 multi-env file loading.
- **CI workflow:** `ci.yml` para push/PR a main (typecheck + coverage + audit + build).
- **Cobertura global:** Statements 94.8%, Branches 88.64%, Functions 95.23%, Lines 96.33%.

#### CLI & Tooling
- **Config discovery:** Busca `envium.config.*` en root **y** `src/` automáticamente.
- **Nuevos comandos:** `npx envium group [--min] [--dry-run]` y `npx envium flatten [--output] [--stdout]`.
- **`--dry-run`** en `group` para previsualizar auto-grouping.
- **`--stdout`** en `flatten` para imprimir en terminal en lugar de archivo.

#### Documentation
- **README reescrito:** Badges de CI, sección Hot-Reload Engine (`structuredClone`/`isDeepStrictEqual`), sección Contributing, API unificada `envium`, cobertura de thresholds.
- **ANALYSIS.md actualizado:** autoGroup, flatten/group commands, 4 conflict bugs → resueltos, cobertura 94.8%.
- **Doc/project.md actualizado:** Arquitectura actual con `flattening/` sub-módulos, `envSerializer.ts`, CLI commands.
- **CHANGELOG.md:** Nueva entrada v1.2.0 con todos los cambios documentados.
- **.gitignore:** Agregados `ANALYSIS.md`, `coverage/`, `ENV_DOCS.md`, `.env.example`, `envium.d.ts`.

### Changed

#### Architecture
- **Refactor flattening:** `flattening.ts` partido en 5 sub-módulos (path, merge, schema, aliases, index). SRP estricto.
- **`envSerializer.ts`:** Nuevo módulo con `autoGroupEnvData`, `serializeEnv`, `serializeFlatEnv`.
- **Eliminado `unflattenSchema`:** Método deprecado de Injector eliminado, tests migrados a `unflattenAndMerge`.

#### Code Quality
- **Comentarios profesionales:** Limpieza completa en 18 archivos. Solo comentarios donde la lógica no es obvia. Sin emojis en código.
- **`normalizeParsedEnvToSchema`:** Flag `insideGroup` evita split de keys como `ACCESS_KEY_ID` dentro de grupos.
- **`as const` consistente:** CLI `init --ts` genera export con `as const` para inferencia TypeScript.

### Fixed

#### Conflict Bugs
- **BUG 1 (order-dependent):** Flat vs grouped keys del mismo path resolvían según orden de objeto. Ahora los grupos siempre ganan determinísticamente.
- **BUG 2 (flat kills group):** `process.env.SERVER='production'` sobreescribía el grupo entero `SERVER { PORT, DEBUG }`. Guard `exactPath.length === 1` previene overwrite.
- **BUG 3 (system vars leak):** Sin schema, `mergeFlattAndGrouped(process.env, ...)` splitteaba `npm_package_name` → `npm.package.name`. `processEnv` opcional sin default lo elimina.
- **BUG 4 (leaf fallback):** No era bug real. Ya tenía guard `existing === undefined`. Confirmado y documentado.

#### Other Fixes
- **CLI error message:** Template literal con `\n` escapado visualmente en vez de salto de línea real.
- **ExampleGen syntax:** Genera `<GROUP>` en vez de `[GROUP]`.
- **publish trigger:** Cambiado de `push:main` a `release:published`.
- **npm ci --ignore-scripts:** Agregado a workflow para máxima seguridad.

## [1.1.0] - 2026-04-28

### Added
- **`env.onChange` helper method:** A new developer-friendly method to easily listen for specific configuration changes. Supports arrays of keys and partial matching (e.g., listening to `'PORT'` also detects `'API_PORT'`).
- **Structured `change` & `reload` events:** The watcher now diffs the old and new `.env` states. The emitted event payload now includes `keys` (what changed), `changes` (old/new values dict), and `data` (full environment).

### Changed
- **Smart Hot-Reloading:** The file watcher now prevents emitting false `reload` events if the `.env` file was saved but no actual keys or values were modified.
- **Proxy Handlers Fix:** Fixed an internal proxy invariant violation where the `get` trap was failing to return target properties properly when they had `configurable: false` (like the event emitter methods).

## [1.0.1] - 2026-03-27

### Added
- Initial stable release.
- Core `Envium` functionality: Parsing, Validation, Injection, Proxy generation.
- CLI automation tools (`init`, `gen-docs`, `gen-assets`, `check`, `update`).
- Typescript support via deep generic inference.
- Production and Development security strategies.
