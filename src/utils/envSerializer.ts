import type { EnvData, EnvGroup, EnvValue } from '../types/index.js';
import { flattenObject } from './flattening/aliases.js';
import { isSafeKeyShape, safeSet } from './safeObject.js';

/** Groups flat `PREFIX_*` keys into `<PREFIX>` blocks when there are enough. */
export function autoGroupEnvData(parsedData: EnvData, minGroupSize = 2): EnvData {
  const groups: Record<string, EnvGroup> = {};
  const rootKeys: EnvData = {};
  const groupOrder: string[] = [];

  for (const key of Object.keys(parsedData)) {
    const value = parsedData[key];
    if (value === undefined) continue;

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      safeSet(rootKeys, key, value);
      continue;
    }

    const underscoreIndex = key.indexOf('_');
    if (underscoreIndex > 0) {
      const prefix = key.slice(0, underscoreIndex);
      const rest = key.slice(underscoreIndex + 1);

      if (!isSafeKeyShape(prefix) || !isSafeKeyShape(rest)) {
        safeSet(rootKeys, key, value);
        continue;
      }

      if (!groups[prefix]) {
        groups[prefix] = {};
        groupOrder.push(prefix);
      }
      safeSet(groups[prefix] as EnvGroup, rest, value);
    } else {
      safeSet(rootKeys, key, value);
    }
  }

  const result: EnvData = { ...rootKeys };

  for (const prefix of groupOrder) {
    const group = groups[prefix];
    if (!group) continue;

    const groupVars = Object.keys(group);
    if (groupVars.length >= minGroupSize) {
      safeSet(result, prefix, group);
    } else {
      for (const restKey of groupVars) {
        const value = group[restKey];
        if (value !== undefined) safeSet(result, `${prefix}_${restKey}`, value);
      }
    }
  }

  return result;
}

function escapeValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

/** Formats a value for `.env` output, quoting and escaping when required. */
function formatEnvValue(value: unknown): string {
  if (value === null || value === undefined) return '';

  const stringValue = String(value);
  if (stringValue === '' || /[\s#'"\\]/.test(stringValue)) {
    return `"${escapeValue(stringValue)}"`;
  }

  return stringValue;
}

/** Serializes a tree back to grouped `.env` syntax. */
export function serializeEnv(data: EnvData): string {
  const lines: string[] = [];
  const groups: Array<{ name: string; data: EnvGroup }> = [];
  const flatKeys: Array<{ key: string; value: EnvValue }> = [];

  for (const key of Object.keys(data)) {
    const value = data[key];
    if (value === undefined) continue;

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      groups.push({ name: key, data: value as EnvGroup });
    } else {
      flatKeys.push({ key, value: value as EnvValue });
    }
  }

  for (const { key, value } of flatKeys) {
    lines.push(`${key}=${formatEnvValue(value)}`);
  }

  if (flatKeys.length > 0 && groups.length > 0) lines.push('');

  for (const group of groups) {
    lines.push(`<${group.name}>`);
    for (const subKey of Object.keys(group.data)) {
      const value = group.data[subKey];
      if (value === undefined) continue;
      lines.push(`${subKey}=${formatEnvValue(value)}`);
    }
    lines.push(`</${group.name}>`);
    lines.push('');
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  return `${lines.join('\n')}\n`;
}

/** Serializes a tree as flat `GROUP_KEY=value` pairs for cloud platforms. */
export function serializeFlatEnv(data: EnvData): string {
  const flattened = flattenObject(data);
  const lines: string[] = [];

  for (const key of Object.keys(flattened)) {
    lines.push(`${key}=${formatEnvValue(flattened[key])}`);
  }

  return `${lines.join('\n')}\n`;
}
