import { EnvData, EnvGroup, SchemaNode } from '../types/index';
import { mergeFlattAndGrouped, createFlatAliases } from '../utils/flattening/index.js';

export class Injector {
  static flatten(data: EnvData, prefix = ''): Record<string, string> {
    const result: Record<string, string> = {};
    for (const key in data) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        const value = data[key];
        const newKey = prefix ? `${prefix}_${key}` : key;

        if (typeof value === 'object' && value !== null) {
          Object.assign(result, Injector.flatten(value as EnvGroup, newKey));
        } else {
          result[newKey] = String(value);
        }
      }
    }
    return result;
  }

  static unflattenAndMerge(
    parsedData: EnvData,
    schema?: SchemaNode,
    processEnv?: Record<string, string>
  ): EnvData {
    let result: EnvData = { ...parsedData };

    // Separate root flat keys from groups to avoid order-dependent overwrites.
    // Groups (more explicit) should always win over flat keys with the same path.
    const rootFlatKeys: Record<string, string> = {};
    const groupsOnly: EnvData = {};
    for (const key in parsedData) {
      if (typeof parsedData[key] === 'object' && parsedData[key] !== null && !Array.isArray(parsedData[key])) {
        groupsOnly[key] = parsedData[key];
      } else {
        rootFlatKeys[key] = String(parsedData[key]);
      }
    }

    // Groups flatten takes priority over root flat keys
    const groupsFlat = Injector.flatten(groupsOnly);
    const parsedFlat: Record<string, string> = { ...rootFlatKeys };
    for (const key in groupsFlat) {
      parsedFlat[key] = groupsFlat[key]; // groups win
    }

    result = mergeFlattAndGrouped(parsedFlat, result, schema, { allowLeafFallback: true });

    // process.env overrides are explicitly passed by the caller (e.g., initialize())
    if (processEnv) {
      result = mergeFlattAndGrouped(processEnv, result, schema, { allowLeafFallback: true });
    }

    return result;
  }

  static createFlatAliases(data: EnvData, target: Record<string, any> = process.env): void {
    const flatAliases = createFlatAliases(data);

    for (const flatKey in flatAliases) {
      if (!(flatKey in target)) {
        target[flatKey] = flatAliases[flatKey];
      }
    }
  }

  static inject(
    target: NodeJS.ProcessEnv | Record<string, any>,
    data: EnvData,
    options: { writable: boolean; configurable: boolean }
  ): void {
    const flattened = Injector.flatten(data);

    for (const key in flattened) {
      if (Object.prototype.hasOwnProperty.call(flattened, key)) {
        Object.defineProperty(target, key, {
          value: flattened[key],
          writable: options.writable,
          enumerable: true,
          configurable: options.configurable,
        });
      }
    }
  }
}
