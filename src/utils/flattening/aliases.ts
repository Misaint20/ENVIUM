import type { EnvData } from '../../types/index.js';

export function flattenObject(obj: EnvData, prefix = ''): Record<string, any> {
  const result: Record<string, any> = {};

  for (const key in obj) {
    const value = obj[key];
    const newKey = prefix ? `${prefix}_${key}` : key;

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value as EnvData, newKey));
    } else {
      result[newKey] = value;
    }
  }

  return result;
}

export function createFlatAliases(
  nestedData: EnvData,
  prefix = ''
): Record<string, any> {
  return flattenObject(nestedData, prefix);
}
