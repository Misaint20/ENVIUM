import { EnviumSecurityError, EnviumConfigError } from '../errors.js';

const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_KEY_LENGTH = 128;

export function isDangerousKey(key: string): boolean {
  return DANGEROUS_KEYS.has(key.toLowerCase());
}

export function isSafeKeyShape(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= MAX_KEY_LENGTH &&
    ENV_KEY_RE.test(key) &&
    !isDangerousKey(key) &&
    !/[\u0000-\u001f\u007f]/.test(key)
  );
}

/** Throws a security error when the key could pollute an object prototype. */
export function assertSafeKey(key: string, path?: string): void {
  if (!isSafeKeyShape(key)) {
    const shown = key.length > 32 ? `${key.slice(0, 32)}…` : key;
    throw new EnviumSecurityError(`Unsafe environment key rejected: '${shown}'.`, 'ENVIUM_SECURITY_UNSAFE_KEY', {
      path: path ?? shown,
    });
  }
}

export function assertValidEnvKey(key: string): void {
  assertSafeKey(key);
}

export function assertValidGroupName(name: string): void {
  assertSafeKey(name);
}

/**
 * Assigns an own, enumerable property without ever walking the prototype chain.
 * Using `defineProperty` keeps `__proto__`-style keys from mutating prototypes.
 */
export function safeSet<T extends object>(target: T, key: string, value: unknown): void {
  assertSafeKey(key);
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

/** Reads an own property, returning undefined for unsafe keys. */
export function safeGet<T>(target: Record<string, T> | undefined, key: string): T | undefined {
  if (!target || isDangerousKey(key)) return undefined;
  return Object.prototype.hasOwnProperty.call(target, key) ? target[key] : undefined;
}

export function safeDelete(target: object, key: string): void {
  if (isDangerousKey(key)) return;
  if (Object.prototype.hasOwnProperty.call(target, key)) {
    delete (target as Record<string, unknown>)[key];
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Recursively freezes an object graph (cycles are handled). */
export function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value !== 'object' || value === null) return value;
  if (seen.has(value)) return value;
  seen.add(value);

  for (const key of Object.keys(value)) {
    deepFreeze((value as Record<string, unknown>)[key], seen);
  }

  return Object.freeze(value);
}

/** Validates every segment of a nested path produced from schema or input. */
export function assertSafePath(path: readonly string[]): void {
  for (const segment of path) {
    if (!isSafeKeyShape(segment)) {
      throw new EnviumConfigError(`Unsafe schema path segment '${segment.slice(0, 32)}'.`, 'ENVIUM_CONFIG_INVALID', {
        path: path.join('.'),
      });
    }
  }
}
