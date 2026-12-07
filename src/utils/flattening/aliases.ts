import type { EnvData } from '../../types/index.js';
import { isSafeKeyShape, safeSet } from '../safeObject.js';

export function flattenObject(obj: EnvData, prefix = '', depth = 0): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  if (depth > 64) return result;

  for (const key of Object.keys(obj)) {
    if (!isSafeKeyShape(key)) continue;

    const value = obj[key];
    const newKey = prefix ? `${prefix}_${key}` : key;

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value as EnvData, newKey, depth + 1));
    } else {
      safeSet(result, newKey, value);
    }
  }

  return result;
}

export function createFlatAliases(nestedData: EnvData, prefix = ''): Record<string, unknown> {
  return flattenObject(nestedData, prefix);
}
