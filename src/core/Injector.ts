import type { EnvData, EnvGroup, SchemaNode } from '../types/index.js';
import { mergeFlattAndGrouped, createFlatAliases } from '../utils/flattening/index.js';
import { isPlainObject, safeSet } from '../utils/safeObject.js';

export class Injector {
  /** Flattens a nested tree into `GROUP_KEY` strings. */
  static flatten(data: EnvData, prefix = '', depth = 0): Record<string, string> {
    const result: Record<string, string> = {};
    if (depth > 64) return result;

    for (const key of Object.keys(data)) {
      const value = data[key];
      const newKey = prefix ? `${prefix}_${key}` : key;

      if (typeof value === 'object' && value !== null) {
        Object.assign(result, Injector.flatten(value as EnvGroup, newKey, depth + 1));
      } else {
        safeSet(result, newKey, String(value));
      }
    }

    return result;
  }

  static unflattenAndMerge(
    parsedData: EnvData,
    schema?: SchemaNode,
    processEnv?: Record<string, string | undefined>,
    options?: { autocast?: 'all' | 'schema' | 'none' }
  ): EnvData {
    const rootFlatKeys: Record<string, string> = {};
    const groupsOnly: EnvData = {};

    for (const key of Object.keys(parsedData)) {
      const value = parsedData[key];
      if (isPlainObject(value)) {
        safeSet(groupsOnly, key, value);
      } else if (value !== undefined) {
        safeSet(rootFlatKeys, key, String(value));
      }
    }

    // Groups always take priority over flat root keys with the same path.
    const groupsFlat = Injector.flatten(groupsOnly);
    const parsedFlat: Record<string, string | undefined> = { ...rootFlatKeys };
    for (const key of Object.keys(groupsFlat)) {
      safeSet(parsedFlat, key, groupsFlat[key]);
    }

    const mergeOptions = { allowLeafFallback: true, autocast: options?.autocast ?? 'schema' } as const;
    let result = mergeFlattAndGrouped(parsedFlat, parsedData, schema, mergeOptions);

    // process.env overrides are explicit: only the caller decides to pass them.
    if (processEnv) {
      result = mergeFlattAndGrouped(processEnv, result, schema, mergeOptions);
    }

    return result;
  }

  static createFlatAliases(data: EnvData, target: Record<string, unknown> = process.env): void {
    const flatAliases = createFlatAliases(data);

    for (const flatKey of Object.keys(flatAliases)) {
      if (!(flatKey in target)) {
        safeSet(target, flatKey, flatAliases[flatKey]);
      }
    }
  }

  static inject(
    target: NodeJS.ProcessEnv | Record<string, unknown>,
    data: EnvData,
    options: { writable: boolean; configurable: boolean }
  ): void {
    const flattened = Injector.flatten(data);

    for (const key of Object.keys(flattened)) {
      Object.defineProperty(target, key, {
        value: flattened[key],
        writable: options.writable,
        enumerable: true,
        configurable: options.configurable,
      });
    }
  }
}
