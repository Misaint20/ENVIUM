import type { EnvData, SchemaNode, FieldSpec } from '../../types/index.js';
import { flattenObject } from './aliases.js';
import { getNestedValue } from './path.js';

function createFlatToNestedMap(
  schema: SchemaNode,
  prefix: string
): Record<string, string[]> {
  const map: Record<string, string[]> = {};

  for (const key in schema) {
    const node = schema[key];
    const newPrefix = prefix ? `${prefix}_${key}` : key;

    if (typeof node === 'object' && node !== null && !('type' in node)) {
      Object.assign(map, createFlatToNestedMap(node as SchemaNode, newPrefix));
    } else {
      map[newPrefix] = newPrefix.split('_');
    }
  }

  return map;
}

export function unflattenFromSchema(
  flatData: Record<string, any>,
  schema: SchemaNode,
  prefix = ''
): EnvData {
  const result: EnvData = {};

  for (const key in schema) {
    const node = schema[key];
    const flatKey = prefix ? `${prefix}_${key}` : key;

    if (typeof node === 'object' && node !== null && !('type' in node)) {
      if (!result[key]) {
        result[key] = {};
      }
      (result[key] as EnvData) = unflattenFromSchema(flatData, node as SchemaNode, flatKey);
    } else {
      const fieldSpec = node as FieldSpec;
      const value = flatData[flatKey];

      if (value !== undefined) {
        result[key] = value;
      } else if (fieldSpec.default !== undefined) {
        result[key] = fieldSpec.default;
      } else if (fieldSpec.required) {
        throw new Error(`Required field '${flatKey}' is missing`);
      }
    }
  }

  return result;
}

export function addFlatAliasesToData(data: EnvData, schema?: SchemaNode): void {
  if (!schema) return;

  const flatToNestedMap = createFlatToNestedMap(schema, '');

  for (const [flatKey, nestedPath] of Object.entries(flatToNestedMap)) {
    const value = getNestedValue(data, nestedPath);
    if (value !== undefined) {
      const parts = flatKey.split('_');
      if (parts.length >= 2) {
        const groupName = parts[0];
        const aliasKey = parts.slice(1).join('_');
        if (data[groupName] && typeof data[groupName] === 'object') {
          (data[groupName] as any)[aliasKey] = value;
        }
      }
    }
  }
}
