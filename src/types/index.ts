export type EnvValue = string | number | boolean;
export type EnvGroup = { [key: string]: EnvValue | EnvGroup };
export type EnvData = { [key: string]: EnvValue | EnvGroup };

export type FieldType = 'string' | 'number' | 'boolean';

interface FieldSpecBase {
  /** When true, initialization fails if the value is missing and has no default. */
  required?: boolean;
  /** Human readable description used by the documentation generators. */
  description?: string;
}

/**
 * Discriminated field definition: `default` must match `type`.
 *
 * @example
 * ```ts
 * const schema = defineSchema({
 *   PORT: { type: 'number', required: true, default: 3000 },
 *   DEBUG: { type: 'boolean', default: false },
 * });
 * ```
 */
export type FieldSpec =
  | (FieldSpecBase & { type: 'string'; default?: string })
  | (FieldSpecBase & { type: 'number'; default?: number })
  | (FieldSpecBase & { type: 'boolean'; default?: boolean });

/** @deprecated Use {@link FieldSpec}. */
export type FieldDefinition = FieldSpec;

export interface SchemaNode {
  [key: string]: FieldSpec | SchemaNode;
}

export type InferType<T extends FieldType> = T extends 'number'
  ? number
  : T extends 'boolean'
    ? boolean
    : string;

/**
 * Infers the runtime shape of the environment from a schema. Fields without
 * `required: true` are optional, matching the validator behavior.
 */
export type InferSchema<T> = T extends object
  ? {
      -readonly [K in keyof T]: T[K] extends { type: infer U extends FieldType }
        ? T[K] extends { required: true }
          ? InferType<U>
          : InferType<U> | undefined
        : T[K] extends SchemaNode
          ? InferSchema<T[K]>
          : never;
    }
  : never;

/** Recursively marks every property and nested property as readonly. */
export type DeepReadonly<T> = T extends (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

/**
 * Union of flat keys accepted by `onChange`, e.g. `'SERVER_PORT' | 'SERVER_HOST'`.
 */
export type FlatKeys<T> = T extends SchemaNode
  ? {
      [K in keyof T & string]: T[K] extends { type: FieldType }
        ? K
        : `${K}_${FlatKeys<T[K]>}`;
    }[keyof T & string]
  : never;

/** @deprecated Use {@link SchemaField}, kept for backwards compatibility. */
export type SchemaField<T extends FieldSpec> = T['required'] extends true
  ? InferType<T['type']>
  : InferType<T['type']> | undefined;

export type EnviumMode = 'development' | 'production';
export type DuplicatePolicy = 'error' | 'warn' | 'last';
export type AutocastMode = 'all' | 'schema' | 'none';
export type ProcessEnvMode = 'read' | 'write' | 'none';

export interface ParseLimits {
  maxFileBytes: number;
  maxDepth: number;
  maxVars: number;
  maxKeyLength: number;
  maxLineLength: number;
}

export interface ParseOptions {
  limits?: Partial<ParseLimits>;
  onDuplicate?: DuplicatePolicy;
  /** Path (or label) used in error messages; never includes file contents. */
  source?: string;
  /** Receives duplicate-key warnings. Defaults to silent. */
  logger?: Pick<EnviumLogger, 'warn'>;
}

export interface ParseMetadata {
  style: 'grouped' | 'flat' | 'mixed';
  groups: string[];
}

export interface ParseResult {
  data: EnvData;
  metadata: ParseMetadata;
}

export interface EnvChanges<T = SchemaNode> {
  keys: string[];
  changes: Record<string, { old: unknown; new: unknown }>;
  data: EnvData;
  schema?: T;
}

export interface EnviumLogger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

/** A RegExp, a list of key fragments, or a predicate over the key. */
export type RedactRule = RegExp | string[] | ((key: string) => boolean);

export interface IStrategy {
  /** False in production: every mutation through the proxy is rejected. */
  readonly canMutate: boolean;
  apply(target: NodeJS.ProcessEnv, data: EnvData): void;
  destroy(): void;
}

/**
 * Module augmentation point for the untyped singleton.
 *
 * @example
 * ```ts
 * declare module 'envium-js' {
 *   interface EnviumSchema {
 *     SERVER: { PORT: { type: 'number'; required: true } };
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface EnviumSchema {}

export interface EnviumConfig<T extends object = SchemaNode> {
  /** Path to the base env file. Defaults to `.env` next to the process cwd. */
  path?: string;
  /** Overrides NODE_ENV detection. */
  mode?: EnviumMode;
  /** Enables the dev file watcher. Defaults to true in development. */
  watch?: boolean;
  schema?: T;
  /**
   * @deprecated The runtime no longer rewrites `.env` files.
   * Use `npx envium group --write` instead.
   */
  autoGroup?: boolean;
  /** Additional files merged on top of the base file. */
  envFiles?: string[];
  /**
   * Controls interaction with `process.env`:
   * - `read`: use process.env values as overrides.
   * - `write`: also inject parsed values into process.env (dev only aliases).
   * - `none`: never read or write process.env (default in v2).
   */
  processEnv?: ProcessEnvMode;
  /** Custom logger. Defaults to silent in production and console in development. */
  logger?: Partial<EnviumLogger>;
  /** Enables redaction of sensitive keys in inspect/toJSON output. */
  redact?: RedactRule;
  /** String-to-native casting strategy. Defaults to `schema`. */
  autocast?: AutocastMode;
  /** Duplicate key policy. Defaults to `warn`. */
  onDuplicate?: DuplicatePolicy;
  /** Parser limits. */
  limits?: Partial<ParseLimits>;
  /** Makes the returned type readonly (runtime is always readonly in production). */
  readonly?: boolean;
}

export interface EnviumApi<T extends object = SchemaNode> {
  init(config?: EnviumConfig<T>): void;
  on(event: 'change' | 'reload', listener: (event: EnvChanges<T>) => void): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  off(event: 'change' | 'reload', listener: (event: EnvChanges<T>) => void): void;
  off(event: string, listener?: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): boolean;
  onChange(
    keys: FlatKeys<T> | FlatKeys<T>[] | string | string[],
    listener: (event: EnvChanges<T>) => void
  ): void;
  readonly activeMode: EnviumMode;
  readonly isInitialized: boolean;
  /** Returns the raw (unredacted) value for a dotted path. */
  reveal(path: string): EnvValue | EnvGroup | undefined;
  destroy(): void;
  /** Reference to self for ergonomic access. */
  readonly env: Envium<T>;
}

export type Envium<T extends object = EnviumSchema> = InferSchema<T> & EnviumApi<T>;

export type ReadonlyEnv<T extends object = EnviumSchema> = DeepReadonly<InferSchema<T>> & EnviumApi<T>;

/** @deprecated Use {@link Envium}. */
export type EnvProxy<T extends SchemaNode = SchemaNode> = Envium<T>;

export function defineSchema<const T extends SchemaNode>(schema: T): T {
  return schema;
}
