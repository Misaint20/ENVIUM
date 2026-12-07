# Migrating from Envium 1.x to 2.0

Envium 2.0 hardens parsing and makes the typed factory the recommended API. The
singleton (`envium.init(...)`) still works, but some defaults changed.

## 1. Node.js 20+

`engines` is now `>=20`. Update CI images and local runtimes before upgrading.

## 2. `process.env` is no longer modified by default

In v1, `init()` copied parsed values into `process.env` and created flat aliases.
In v2 the default is `processEnv: 'none'`.

```ts
// v1 behavior, opt in explicitly
envium.init({ schema, processEnv: 'write' });
```

- `'read'`: use `process.env` as overrides without writing back.
- `'write'`: inject values (and development-only flat aliases).
- `'none'` (default): never read from or write to `process.env`.

## 3. Production is actually read-only

Every `set`, `defineProperty` and `delete` through the proxy now throws
`TypeError` at every nesting level. Code that mutated `envium.SERVER.PORT` in
production will fail fast; move those mutations to configuration instead.

`JSON.stringify(env)` and `toJSON` now redact keys such as `*_SECRET`,
`*_TOKEN`, `*_PASSWORD` and `API_KEY`. `console.log`/`inspect` are not a
redaction boundary, so never log the proxy. Use `env.reveal('DB.PASSWORD')`
for the raw value. Production logs are silent unless you pass a `logger`.

## 4. Stricter input validation

The parser now rejects:

- keys or groups that are not `[A-Za-z_][A-Za-z0-9_]*`
- `__proto__`, `constructor` and `prototype`
- unbalanced quotes, control characters and lines without `KEY=value`
- files larger than 1 MiB, lines over 8 KiB, more than 10,000 variables or
  schemas deeper than 64 levels

Duplicate keys warn by default; set `onDuplicate: 'error'` to fail instead.
Quoted values are always strings: `PORT="3000"` stays `"3000"`. Use the schema
(`type: 'number'`) to cast it.

## 5. Number casting preserves identifiers

`Caster.cast` no longer returns `Infinity` for huge digit strings and keeps
leading zeros and values over 2^53 as strings:

```ts
env.ACCOUNT_ID; // '12345678901234567890', not 12345678901234567000
env.ZIP_CODE;   // '007', not 7
```

Use `autocast: 'all'` if you depend on the old behavior.

## 6. `autoGroup` no longer rewrites files

`init({ autoGroup: true })` only logs a deprecation warning. Run the explicit
CLI command, which previews by default and writes atomically with a backup:

```bash
npx envium group --write
```

## 7. Typed factory

Prefer `createEnvium` for full inference:

```ts
import { createEnvium } from 'envium-js';
import { schema } from './envium.config';

export const env = createEnvium({ schema, watch: process.env.NODE_ENV !== 'production' });
```

For the singleton, augment the module once:

```ts
declare module 'envium-js' {
  interface EnviumSchema {
    SERVER: { PORT: { type: 'number'; required: true } };
  }
}
```

## 8. Errors are typed and coded

`EnviumError` (and `EnviumParseError`, `EnviumValidationError`,
`EnviumConfigError`, `EnviumSecurityError`) expose `code`, `path`, `line` and
`cause`. Messages never include environment values.

## 9. Removed or deprecated

| v1 | v2 |
| --- | --- |
| `ParseMetadata.keySourceMap` | Removed (built but never consumed) |
| `envium.env` | Kept, returns the same proxy |
| `import { env }` | Deprecated alias of `envium` |
| `import { init }` | Deprecated; use `envium.init()` or `createEnvium()` |
| `schema: true` | Never valid; now a type error |
| `autoGroup` runtime write | Removed; use the CLI |
| CLI `group`/`update` writing by default | Preview by default; pass `--write` |
