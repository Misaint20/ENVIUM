import type { AutocastMode, EnvData, FieldSpec, SchemaNode } from '../../types/index.js';
import { Caster } from '../../core/Caster.js';
import { findNestedPath, setNestedValue, getNestedValue, inferNestedPath } from './path.js';
import { safeDelete } from '../safeObject.js';

export interface MergeOptions {
  allowLeafFallback?: boolean;
  /** `schema` (default) keeps string fields as strings and casts typed fields. */
  autocast?: AutocastMode;
}

function fieldAtPath(schema: SchemaNode | undefined, path: readonly string[]): FieldSpec | undefined {
  if (!schema) return undefined;

  let current: SchemaNode | FieldSpec | undefined = schema;
  for (const segment of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    if ('type' in current) return undefined;
    current = (current as SchemaNode)[segment];
  }

  if (typeof current === 'object' && current !== null && 'type' in current) {
    return current as FieldSpec;
  }
  return undefined;
}

function castValue(raw: unknown, path: readonly string[], schema: SchemaNode | undefined, mode: AutocastMode): unknown {
  if (typeof raw !== 'string') return raw;
  if (mode === 'none') return raw;

  if (mode === 'schema') {
    const field = fieldAtPath(schema, path);
    if (field?.type === 'string') return raw;
  }

  return Caster.cast(raw);
}

function deleteOwnKey(target: EnvData, key: string): void {
  if (Object.prototype.hasOwnProperty.call(target, key)) {
    safeDelete(target, key);
  }
}

/**
 * Merges flat variables into the grouped tree. Explicit groups always win over
 * flat keys, regardless of declaration order.
 */
export function mergeFlattAndGrouped(
  flatVars: Record<string, string | undefined>,
  groupedVars: EnvData,
  schema?: SchemaNode,
  options?: MergeOptions
): EnvData {
  const result: EnvData = { ...groupedVars };
  const allowLeafFallback = options?.allowLeafFallback ?? true;
  const autocast: AutocastMode = options?.autocast ?? 'schema';

  for (const flatKey of Object.keys(flatVars)) {
    const raw = flatVars[flatKey];
    if (raw === undefined) continue;

    if (schema) {
      const exactPath = findNestedPath(flatKey, schema, [], false);
      if (exactPath) {
        // Never replace an existing group object with a scalar.
        if (exactPath.length === 1) {
          const existing = result[exactPath[0] ?? ''];
          if (typeof existing === 'object' && existing !== null && !Array.isArray(existing)) {
            continue;
          }
        }

        setNestedValue(result, exactPath, castValue(raw, exactPath, schema, autocast));

        if (exactPath.length > 1) deleteOwnKey(result, flatKey);
        continue;
      }

      if (allowLeafFallback) {
        const fallbackPath = findNestedPath(flatKey, schema, [], true);
        if (fallbackPath) {
          const existing = getNestedValue(result, fallbackPath);
          if (existing === undefined) {
            setNestedValue(result, fallbackPath, castValue(raw, fallbackPath, schema, autocast));
            deleteOwnKey(result, flatKey);
          }
        }
      }

      continue;
    }

    const inferredPath = inferNestedPath(flatKey);
    if (inferredPath.length > 1) {
      setNestedValue(result, inferredPath, castValue(raw, inferredPath, undefined, autocast));
      deleteOwnKey(result, flatKey);
    }
  }

  return result;
}
