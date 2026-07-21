import type { EnvData, SchemaNode } from '../../types/index.js';
import { Caster } from '../../core/Caster.js';
import { findNestedPath, setNestedValue, getNestedValue, inferNestedPath } from './path.js';

export function mergeFlattAndGrouped(
  flatVars: Record<string, string>,
  groupedVars: EnvData,
  schema?: SchemaNode,
  options?: { allowLeafFallback?: boolean }
): EnvData {
  const result = { ...groupedVars };

  const allowLeafFallback = options?.allowLeafFallback ?? true;

  for (const flatKey in flatVars) {
    const value = flatVars[flatKey];

    if (schema) {
      const exactPath = findNestedPath(flatKey, schema, [], false);
      if (exactPath) {
        // Don't overwrite a group object with a scalar value
        if (exactPath.length === 1) {
          const existing = result[exactPath[0]];
          if (typeof existing === 'object' && existing !== null && !Array.isArray(existing)) {
            continue;
          }
        }

        const castValue = Caster.cast(value);
        setNestedValue(result, exactPath, castValue);

        if (exactPath.length > 1 && Object.prototype.hasOwnProperty.call(result, flatKey)) {
          delete (result as any)[flatKey];
        }

        continue;
      }

      if (allowLeafFallback) {
        const fallbackPath = findNestedPath(flatKey, schema, [], true);
        if (fallbackPath) {
          const existing = getNestedValue(result, fallbackPath);
          if (existing === undefined) {
            const castValue = Caster.cast(value);
            setNestedValue(result, fallbackPath, castValue);

            if (Object.prototype.hasOwnProperty.call(result, flatKey)) {
              delete (result as any)[flatKey];
            }
          }
        }
      }

      continue;
    }

    const inferredPath = inferNestedPath(flatKey);
    if (inferredPath.length > 1) {
      const castValue = Caster.cast(value);
      setNestedValue(result, inferredPath, castValue);

      if (Object.prototype.hasOwnProperty.call(result, flatKey)) {
        delete (result as any)[flatKey];
      }
    }
  }

  return result;
}
