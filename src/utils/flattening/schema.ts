import type { EnvData, FieldSpec, SchemaNode } from '../../types/index.js';
import { getNestedValue } from './path.js';
import { isSafeKeyShape, safeGet, safeSet } from '../safeObject.js';

/**
 * Precomputes the flat-key -> nested-path index once per schema. This turns the
 * per-key schema walk into a `Map` lookup during merges and alias generation.
 */
export function buildSchemaIndex(schema: SchemaNode, prefix = '', index = new Map<string, string[]>(), depth = 0): Map<string, string[]> {
  if (depth > 64) return index;

  for (const key of Object.keys(schema)) {
    const node = schema[key];
    if (node === undefined || !isSafeKeyShape(key)) continue;

    const flatKey = prefix ? `${prefix}_${key}` : key;

    if (typeof node === 'object' && !('type' in node)) {
      buildSchemaIndex(node as SchemaNode, flatKey, index, depth + 1);
    } else {
      index.set(flatKey, flatKey.split('_'));
    }
  }

  return index;
}

export function unflattenFromSchema(
  flatData: Record<string, unknown>,
  schema: SchemaNode,
  prefix = ''
): EnvData {
  const result: EnvData = {};

  for (const key of Object.keys(schema)) {
    const node = schema[key];
    if (node === undefined || !isSafeKeyShape(key)) continue;

    const flatKey = prefix ? `${prefix}_${key}` : key;

    if (typeof node === 'object' && !('type' in node)) {
      safeSet(result, key, unflattenFromSchema(flatData, node as SchemaNode, flatKey));
      continue;
    }

    const field = node as FieldSpec;
    const value = flatData[flatKey];

    if (value !== undefined) {
      safeSet(result, key, value);
    } else if (field.default !== undefined) {
      safeSet(result, key, field.default);
    } else if (field.required) {
      throw new Error(`Required field '${flatKey}' is missing`);
    }
  }

  return result;
}

/**
 * Adds flat aliases inside each group so `env.AWS.ACCESS_KEY_ID` mirrors
 * `env.AWS.ACCESS.KEY.ID`. Aliases never overwrite existing values.
 */
export function addFlatAliasesToData(
  data: EnvData,
  schema?: SchemaNode,
  precomputed?: Map<string, string[]>
): void {
  if (!schema) return;

  const flatToNestedMap = precomputed ?? buildSchemaIndex(schema);

  for (const [flatKey, nestedPath] of flatToNestedMap) {
    const value = getNestedValue(data, nestedPath);
    if (value === undefined) continue;

    const parts = flatKey.split('_');
    if (parts.length < 2) continue;

    const groupName = parts[0];
    if (!groupName || !isSafeKeyShape(groupName)) continue;

    const group = safeGet(data, groupName);
    if (typeof group !== 'object' || group === null || Array.isArray(group)) continue;

    const aliasKey = parts.slice(1).join('_');
    if (!aliasKey || !isSafeKeyShape(aliasKey)) continue;

    if (!Object.prototype.hasOwnProperty.call(group, aliasKey)) {
      safeSet(group, aliasKey, value);
    }
  }
}
