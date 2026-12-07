import type { Envium, EnviumConfig, EnviumSchema } from './types/index.js';
import { createEnvium } from './runtime/createEnvium.js';

const singleton = createEnvium<EnviumSchema>();

/**
 * Unified, typed environment accessor.
 *
 * @example
 * ```ts
 * import { envium } from 'envium-js';
 * envium.init({ schema });
 * console.log(envium.SERVER.PORT);
 * ```
 */
export const envium: Envium<EnviumSchema> = singleton;

/** @deprecated Use `envium`. */
export const env: Envium<EnviumSchema> = envium;

/** @deprecated Use `envium.init()`. */
export const init = (config?: EnviumConfig<EnviumSchema>): void => envium.init(config);

export default envium;

export { createEnvium };
export { EnviumError, EnviumParseError, EnviumValidationError, EnviumConfigError, EnviumSecurityError } from './errors.js';
export type { EnviumErrorCode, EnviumErrorOptions } from './errors.js';
export { createConsoleLogger, silentLogger } from './logger.js';
export { VERSION } from './version.js';
export { autoGroupEnvData } from './utils/envSerializer.js';
export { serializeEnv, serializeFlatEnv } from './utils/envSerializer.js';
export { defineSchema } from './types/index.js';

export type {
  AutocastMode,
  DeepReadonly,
  DuplicatePolicy,
  EnvChanges,
  EnvData,
  EnvGroup,
  EnviumConfig,
  EnviumLogger,
  EnviumMode,
  EnviumSchema,
  Envium,
  EnvProxy,
  EnvValue,
  FieldDefinition,
  FieldSpec,
  FieldType,
  FlatKeys,
  IStrategy,
  InferSchema,
  InferType,
  ParseLimits,
  ParseMetadata,
  ParseOptions,
  ParseResult,
  ProcessEnvMode,
  ReadonlyEnv,
  RedactRule,
  SchemaField,
  SchemaNode,
} from './types/index.js';
