import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { EnviumConfigError, EnviumError, EnviumParseError, EnviumValidationError } from '../errors.js';
import { resolveLimits } from '../limits.js';
import type {
  EnvData,
  EnviumConfig,
  EnviumLogger,
  EnviumMode,
  ParseLimits,
  ParseMetadata,
  ParseResult,
  SchemaNode,
} from '../types/index.js';
import { Parser } from '../core/Parser.js';
import { Injector } from '../core/Injector.js';
import { NativeValidator } from '../validation/NativeValidator.js';
import { addFlatAliasesToData } from '../utils/flattening/index.js';
import { isPlainObject, safeSet } from '../utils/safeObject.js';

export interface LoadedEnv {
  data: EnvData;
  metadata: ParseMetadata;
  mode: EnviumMode;
  path: string;
}

function resolveModeFromEnv(config: EnviumConfig, parsed: EnvData): EnviumMode {
  if (config.mode !== undefined) {
    if (config.mode !== 'development' && config.mode !== 'production') {
      throw new EnviumConfigError(`Invalid mode '${String(config.mode)}'.`, 'ENVIUM_CONFIG_INVALID', {
        path: 'mode',
      });
    }
    return config.mode;
  }

  const fromFile = parsed.NODE_ENV;
  const candidate =
    (typeof fromFile === 'string' ? fromFile : undefined) ?? process.env.NODE_ENV ?? 'development';

  return candidate.toLowerCase() === 'production' ? 'production' : 'development';
}

function readEnvFile(filePath: string, limits: ParseLimits): string | null {
  if (!fs.existsSync(filePath)) return null;

  const stats = fs.statSync(filePath);
  if (!stats.isFile()) {
    throw new EnviumConfigError(`Env path is not a regular file: ${filePath}`, 'ENVIUM_CONFIG_INVALID');
  }
  if (stats.size > limits.maxFileBytes) {
    throw new EnviumParseError(
      `File exceeds the maximum size of ${limits.maxFileBytes} bytes: ${filePath}`,
      'ENVIUM_PARSE_LIMIT_EXCEEDED'
    );
  }

  return fs.readFileSync(filePath, 'utf8');
}

function deepMerge(target: EnvData, override: EnvData): void {
  for (const key of Object.keys(override)) {
    const overrideValue = override[key];
    if (overrideValue === undefined) continue;

    const baseValue = target[key];

    if (isPlainObject(overrideValue) && isPlainObject(baseValue)) {
      deepMerge(baseValue as EnvData, overrideValue as EnvData);
    } else {
      safeSet(target, key, overrideValue);
    }
  }
}

/**
 * Reads the base env file plus any override files, returning merged data and the
 * resolved mode. Parse errors in override files are logged and skipped; the base
 * file must always be valid.
 */
export function loadEnvFiles<T extends SchemaNode>(
  config: EnviumConfig<T>,
  logger: EnviumLogger
): LoadedEnv {
  const limits = resolveLimits(config.limits);
  const envPath = config.path ?? '.env';
  const parseOptions = {
    limits,
    ...(config.onDuplicate === undefined ? {} : { onDuplicate: config.onDuplicate }),
    logger,
    source: envPath,
  };

  let parseResult: ParseResult;

  try {
    const content = readEnvFile(envPath, limits);
    parseResult = Parser.parse(content ?? '', parseOptions);
  } catch (error) {
    if (error instanceof EnviumError) throw error;
    throw new EnviumParseError(`Failed to read env file at ${envPath}.`, 'ENVIUM_PARSE_INVALID_LINE', {
      cause: error,
    });
  }

  const mode = resolveModeFromEnv(config, parseResult.data);
  const metadata = parseResult.metadata;

  if (config.autoGroup) {
    logger.warn('The `autoGroup` runtime option is deprecated and no longer rewrites files. Use `npx envium group --write`.');
  }

  const envFiles = config.envFiles ?? (mode === 'production' ? ['.env.production'] : ['.env.local']);
  const baseDir = nodePath.dirname(nodePath.resolve(envPath));

  for (const envFile of envFiles) {
    const filePath = nodePath.isAbsolute(envFile) ? envFile : nodePath.resolve(baseDir, envFile);

    try {
      const content = readEnvFile(filePath, limits);
      if (content === null) continue;

      const override = Parser.parse(content, { ...parseOptions, source: filePath });
      deepMerge(parseResult.data, override.data);

      for (const group of override.metadata.groups) {
        if (!metadata.groups.includes(group)) metadata.groups.push(group);
      }

      if (override.metadata.style !== 'flat') {
        metadata.style = override.metadata.style;
      }

      logger.debug(`Loaded ${filePath} (${Object.keys(override.data).length} keys)`);
    } catch (error) {
      logger.warn(`Failed to parse env file ${filePath}: ${(error as Error).message}`);
    }
  }

  return { data: parseResult.data, metadata, mode, path: envPath };
}

/**
 * Applies schema merging, validation and flat aliases. Throws a coded
 * `EnviumValidationError` when the data does not satisfy the schema.
 */
export function buildEnvData<T extends SchemaNode>(loaded: LoadedEnv, config: EnviumConfig<T>): EnvData {
  if (!config.schema) return loaded.data;

  try {
    const processEnvMode = config.processEnv ?? 'none';
    const overrides =
      processEnvMode === 'none' ? undefined : (process.env as Record<string, string | undefined>);

    const merged = Injector.unflattenAndMerge(
      loaded.data,
      config.schema,
      overrides,
      { autocast: config.autocast ?? 'schema' }
    );

    NativeValidator.validate(merged, config.schema);
    addFlatAliasesToData(merged, config.schema);

    return merged;
  } catch (error) {
    if (error instanceof EnviumValidationError || error instanceof EnviumConfigError) {
      throw new EnviumValidationError(`Schema validation failed: ${error.message}`, error.code, {
        cause: error,
        ...(error.path === undefined ? {} : { path: error.path }),
      });
    }

    throw new EnviumValidationError(
      `Schema validation failed: ${(error as Error).message}`,
      'ENVIUM_VALIDATION_TYPE',
      { cause: error }
    );
  }
}
