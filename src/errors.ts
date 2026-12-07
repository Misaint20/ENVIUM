/**
 * Stable error codes returned by Envium. Messages never include environment
 * values, so it is safe to log an EnviumError in production.
 */
export type EnviumErrorCode =
  | 'ENVIUM_PARSE_INVALID_KEY'
  | 'ENVIUM_PARSE_INVALID_GROUP'
  | 'ENVIUM_PARSE_INVALID_LINE'
  | 'ENVIUM_PARSE_UNBALANCED_QUOTE'
  | 'ENVIUM_PARSE_LIMIT_EXCEEDED'
  | 'ENVIUM_PARSE_DUPLICATE_KEY'
  | 'ENVIUM_VALIDATION_MISSING'
  | 'ENVIUM_VALIDATION_TYPE'
  | 'ENVIUM_VALIDATION_GROUP'
  | 'ENVIUM_VALIDATION_DEPTH'
  | 'ENVIUM_CONFIG_INVALID'
  | 'ENVIUM_SECURITY_UNSAFE_KEY'
  | 'ENVIUM_CLI_PATH_ESCAPE';

export interface EnviumErrorOptions {
  /** Dotted path of the offending entry, e.g. `SERVER.PORT`. */
  path?: string;
  /** 1-based line number, when the error comes from parsing a file. */
  line?: number;
  cause?: unknown;
}

/**
 * Base class for every error thrown by Envium. Use `error.code` for programmatic
 * handling and `error.path` / `error.line` to point the user at the entry.
 *
 * @example
 * ```ts
 * try {
 *   envium.init({ schema });
 * } catch (error) {
 *   if (error instanceof EnviumError && error.code === 'ENVIUM_VALIDATION_MISSING') {
 *     console.error(error.path);
 *   }
 * }
 * ```
 */
export class EnviumError extends Error {
  readonly code: EnviumErrorCode;
  readonly path?: string;
  readonly line?: number;

  constructor(message: string, code: EnviumErrorCode, options: EnviumErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    if (options.path !== undefined) this.path = options.path;
    if (options.line !== undefined) this.line = options.line;
  }
}

/** Raised when a `.env` file cannot be parsed safely. */
export class EnviumParseError extends EnviumError {
  constructor(message: string, code: EnviumErrorCode, options: EnviumErrorOptions = {}) {
    super(message, code, options);
  }
}

/** Raised when the data does not satisfy the schema. */
export class EnviumValidationError extends EnviumError {
  constructor(message: string, code: EnviumErrorCode, options: EnviumErrorOptions = {}) {
    super(message, code, options);
  }
}

/** Raised for invalid configuration or limits. */
export class EnviumConfigError extends EnviumError {
  constructor(message: string, code: EnviumErrorCode = 'ENVIUM_CONFIG_INVALID', options: EnviumErrorOptions = {}) {
    super(message, code, options);
  }
}

/** Raised when an input key would be unsafe to assign (e.g. `__proto__`). */
export class EnviumSecurityError extends EnviumError {
  constructor(message: string, code: EnviumErrorCode = 'ENVIUM_SECURITY_UNSAFE_KEY', options: EnviumErrorOptions = {}) {
    super(message, code, options);
  }
}
