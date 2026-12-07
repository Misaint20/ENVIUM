import { EnviumConfigError } from './errors.js';
import type { ParseLimits } from './types/index.js';

/** Conservative defaults that keep parsing linear and bounded. */
export const DEFAULT_LIMITS: Readonly<ParseLimits> = Object.freeze({
  maxFileBytes: 1024 * 1024,
  maxDepth: 32,
  maxVars: 10_000,
  maxKeyLength: 128,
  maxLineLength: 8_192,
});

function positiveInteger(value: unknown, name: keyof ParseLimits): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new EnviumConfigError(`Invalid limit '${name}': expected a positive integer.`, 'ENVIUM_CONFIG_INVALID', {
      path: name,
    });
  }
  return value;
}

/** Merges user limits with the defaults and validates each value once. */
export function resolveLimits(partial?: Partial<ParseLimits>): ParseLimits {
  const resolved: ParseLimits = { ...DEFAULT_LIMITS };
  if (!partial) return resolved;

  for (const key of Object.keys(partial) as Array<keyof ParseLimits>) {
    const value = partial[key];
    if (value === undefined) continue;
    resolved[key] = positiveInteger(value, key);
  }

  return resolved;
}
