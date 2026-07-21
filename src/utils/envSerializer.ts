import type { EnvData, EnvGroup } from '../types/index.js';
import { flattenObject } from './flattening/aliases.js';

export function autoGroupEnvData(parsedData: EnvData, minGroupSize = 2): EnvData {
  const groups: Record<string, EnvGroup> = {};
  const rootKeys: EnvData = {};
  const groupOrder: string[] = [];

  for (const key in parsedData) {
    if (!Object.prototype.hasOwnProperty.call(parsedData, key)) continue;

    const value = parsedData[key];

    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      rootKeys[key] = value;
      continue;
    }

    const underscoreIdx = key.indexOf('_');
    if (underscoreIdx > 0) {
      const prefix = key.slice(0, underscoreIdx);
      const rest = key.slice(underscoreIdx + 1);

      if (!groups[prefix]) {
        groups[prefix] = {};
        groupOrder.push(prefix);
      }
      groups[prefix][rest] = value;
    } else {
      rootKeys[key] = value;
    }
  }

  const result: EnvData = { ...rootKeys };
  for (const prefix of groupOrder) {
    const groupVars = Object.keys(groups[prefix]);
    if (groupVars.length >= minGroupSize) {
      result[prefix] = groups[prefix];
    } else {
      for (const restKey of groupVars) {
        result[`${prefix}_${restKey}`] = groups[prefix][restKey];
      }
    }
  }

  return result;
}

export function serializeEnv(data: EnvData): string {
  const lines: string[] = [];

  const groups: Array<{ name: string; data: EnvGroup }> = [];
  const flatKeys: Array<{ key: string; value: any }> = [];

  for (const key in data) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) continue;

    const value = data[key];
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      groups.push({ name: key, data: value as EnvGroup });
    } else {
      flatKeys.push({ key, value });
    }
  }

  for (const { key, value } of flatKeys) {
    lines.push(`${key}=${formatEnvValue(value)}`);
  }

  if (flatKeys.length > 0 && groups.length > 0) {
    lines.push('');
  }

  for (const group of groups) {
    lines.push(`<${group.name}>`);
    for (const subKey in group.data) {
      if (!Object.prototype.hasOwnProperty.call(group.data, subKey)) continue;
      lines.push(`${subKey}=${formatEnvValue(group.data[subKey])}`);
    }
    lines.push(`</${group.name}>`);
    lines.push('');
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines.join('\n') + '\n';
}

export function serializeFlatEnv(data: EnvData): string {
  const flattened = flattenObject(data);
  const lines: string[] = [];

  for (const key in flattened) {
    if (!Object.prototype.hasOwnProperty.call(flattened, key)) continue;
    lines.push(`${key}=${formatEnvValue(flattened[key])}`);
  }

  return lines.join('\n') + '\n';
}

function formatEnvValue(value: any): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(' ') || str.includes('#') || str.includes("'") || str.includes('"') || str === '') {
    return `"${str}"`;
  }
  return str;
}
