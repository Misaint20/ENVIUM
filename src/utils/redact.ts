import type { EnvData, EnvValue, RedactRule } from '../types/index.js';
import { isPlainObject, safeSet } from './safeObject.js';

/** Marker written instead of a sensitive value. */
export const REDACTED = '***';

const DEFAULT_SENSITIVE_RE = /(SECRET|TOKEN|PASSWORD|PASS|PRIVATE|CREDENTIAL|DSN|AUTH|CERT|_KEY|^KEY$|APIKEY)/i;

/**
 * Builds a predicate that reports whether a key should be redacted. The default
 * rule covers the common secret naming conventions; pass your own RegExp,
 * fragments or predicate to override it.
 */
export function createRedactor(rule?: RedactRule): (key: string) => boolean {
  if (typeof rule === 'function') return rule;

  if (Array.isArray(rule)) {
    const fragments = rule.map((fragment) => fragment.toUpperCase());
    return (key: string) => {
      const upper = key.toUpperCase();
      return fragments.some((fragment) => upper.includes(fragment));
    };
  }

  if (rule instanceof RegExp) {
    return (key: string) => {
      rule.lastIndex = 0;
      return rule.test(key);
    };
  }

  return (key: string) => DEFAULT_SENSITIVE_RE.test(key);
}

/** Returns a shallow copy of the tree with sensitive leaves replaced by `***`. */
export function redactTree(
  data: EnvData,
  isSensitive: (key: string) => boolean,
  seen = new WeakSet<object>()
): EnvData {
  const output: EnvData = {};

  if (seen.has(data)) return output;
  seen.add(data);

  for (const key of Object.keys(data)) {
    const value = data[key];
    if (value === undefined) continue;

    if (isPlainObject(value)) {
      safeSet(output, key, redactTree(value as EnvData, isSensitive, seen));
      continue;
    }

    const redacted: EnvValue = isSensitive(key) ? REDACTED : (value as EnvValue);
    safeSet(output, key, redacted);
  }

  return output;
}
