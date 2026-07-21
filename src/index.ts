import { EnviumConfig, EnvData, SchemaNode, EnvProxy, ParseResult } from './types/index';
import { Parser } from './core/Parser.js';
import { NativeValidator } from './validation/NativeValidator';
import { DevStrategy } from './security/DevStrategy';
import { ProdStrategy } from './security/ProdStrategy';
import { Injector } from './core/Injector';
import { ProxyFactory } from './core/ProxyFactory';
import { addFlatAliasesToData } from './utils/flattening/index.js';
import { autoGroupEnvData, serializeEnv } from './utils/envSerializer.js';
import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { EventEmitter } from 'node:events';
import { isDeepStrictEqual } from 'node:util';

function deepMerge(base: EnvData, override: EnvData): void {
  for (const key in override) {
    if (!Object.prototype.hasOwnProperty.call(override, key)) continue;
    const overrideVal = override[key];
    const baseVal = base[key];
    if (typeof overrideVal === 'object' && overrideVal !== null && !Array.isArray(overrideVal) &&
        typeof baseVal === 'object' && baseVal !== null && !Array.isArray(baseVal)) {
      deepMerge(baseVal as EnvData, overrideVal as EnvData);
    } else {
      base[key] = overrideVal;
    }
  }
}

let proxyEnv: any = {};
let isInitialized = false;
let activeMode: 'development' | 'production' = 'development';
let eventEmitter: EventEmitter | undefined;
let currentStrategy: any = null;

const RESERVED_PROPS = new Set<string | symbol>([
  'init', 'isInitialized', 'activeMode',
  'on', 'off', 'emit', 'onChange', 'destroy', 'env',
  Symbol.for('nodejs.util.inspect.custom') as unknown as string,
]);

function isEnvVar(prop: string | symbol): boolean {
  return typeof prop === 'string' && !RESERVED_PROPS.has(prop);
}

function initialize<T extends SchemaNode>(
  config: EnviumConfig & { schema?: T } = {}
): void {
  if (isInitialized) return;

  const path = config.path || '.env';
  eventEmitter = new EventEmitter();
  eventEmitter.setMaxListeners(50);

  let parseResult: ParseResult;
  try {
    if (fs.existsSync(path)) {
      const content = fs.readFileSync(path, 'utf8');
      parseResult = Parser.parse(content);
    } else {
      parseResult = Parser.parse('');
    }
  } catch (error) {
    throw new Error(`[Envium] Failed to parse .env file at ${path}: ${error}`);
  }

  const parsedNodeEnv = (parseResult.data as any).NODE_ENV;
  const mode = (config.mode || parsedNodeEnv || process.env.NODE_ENV || 'development').toLowerCase();
  activeMode = mode as 'development' | 'production';

  // Load and merge additional env files (e.g. .env.local, .env.production)
  const envFiles = config.envFiles ?? (mode === 'production' ? ['.env.production'] : ['.env.local']);
  const baseDir = nodePath.dirname(nodePath.resolve(path));
  for (const envFile of envFiles) {
    const filePath = nodePath.isAbsolute(envFile) ? envFile : nodePath.resolve(baseDir, envFile);
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        const overrideResult = Parser.parse(content);
        deepMerge(parseResult.data, overrideResult.data);
        parseResult.metadata.groups = [...new Set([...parseResult.metadata.groups, ...overrideResult.metadata.groups])];
        Object.assign(parseResult.metadata.keySourceMap, overrideResult.metadata.keySourceMap);
        if (overrideResult.metadata.style !== 'flat') {
          parseResult.metadata.style = overrideResult.metadata.style;
        }
        console.log(`[Envium] Loaded ${filePath} (${Object.keys(overrideResult.data).length} keys)`);
      }
    } catch (error) {
      console.warn(`[Envium] Failed to parse env file ${filePath}: ${error}`);
    }
  }

  if (config.autoGroup && mode === 'development') {
    const originalSerialized = serializeEnv(parseResult.data);
    const grouped = autoGroupEnvData(parseResult.data);
    const newContent = serializeEnv(grouped);
    if (newContent !== originalSerialized) {
      try {
        fs.writeFileSync(path, newContent, 'utf8');
        parseResult = Parser.parse(newContent);
        console.log(`[Envium] Auto-grouped flat env vars in ${path} (prefix-based grouping)`);
      } catch (e) {
        console.warn(`[Envium] Could not auto-group .env file: ${e}`);
      }
    }
  }

  let unifiedData = parseResult.data;
  if (config.schema) {
    try {
      unifiedData = Injector.unflattenAndMerge(
        parseResult.data,
        config.schema,
        process.env as Record<string, string>
      );
      NativeValidator.validate(unifiedData, config.schema);
    } catch (error) {
      throw new Error(`[Envium] Schema validation failed: ${error}`);
    }
  }

  addFlatAliasesToData(unifiedData, config.schema);
  Injector.createFlatAliases(unifiedData);

  currentStrategy = mode === 'production'
    ? new ProdStrategy()
    : new DevStrategy(path);

  currentStrategy.apply(process.env, unifiedData);

  proxyEnv = ProxyFactory.createEventedProxy(unifiedData, currentStrategy, eventEmitter);

  if (currentStrategy instanceof DevStrategy && config.watch !== false) {
    let previousState = structuredClone(unifiedData);

    currentStrategy.on('reload', (newParsedData: EnvData) => {
      try {
        let reloadData = newParsedData;
        if (config.schema) {
          reloadData = Injector.unflattenAndMerge(
            structuredClone(newParsedData),
            config.schema,
            process.env as Record<string, string>
          );
          NativeValidator.validate(reloadData, config.schema);
        }

        if (config.autoGroup && mode === 'development') {
          const reloadSerialized = serializeEnv(reloadData);
          const regrouped = autoGroupEnvData(reloadData);
          const newSerialized = serializeEnv(regrouped);
          if (newSerialized !== reloadSerialized) {
            try {
              fs.writeFileSync(path, newSerialized, 'utf8');
              reloadData = Parser.parse(newSerialized).data;
            } catch (e) {
              console.warn('[Envium] Could not auto-group on reload:', e);
            }
          }
        }

        addFlatAliasesToData(reloadData, config.schema);

        const changedKeys: string[] = [];
        const changes: Record<string, { old: any; new: any }> = {};

        const allKeys = new Set([...Object.keys(previousState), ...Object.keys(reloadData)]);
        allKeys.forEach((key) => {
          if (!isDeepStrictEqual(previousState[key], reloadData[key])) {
            changedKeys.push(key);
            changes[key] = { old: previousState[key], new: reloadData[key] };
          }
        });

        if (changedKeys.length === 0) return;

        previousState = structuredClone(reloadData);

        Object.keys(unifiedData).forEach(key => delete unifiedData[key]);
        Object.assign(unifiedData, reloadData);

        const changeEvent = { keys: changedKeys, changes, data: unifiedData };

        eventEmitter!.emit('change', changeEvent);
        eventEmitter!.emit('reload', changeEvent);
      } catch (e: any) {
        console.error('[Envium] Hot-Reload rejected due to schema error:', e.message);
      }
    });
  }

  isInitialized = true;
}

function cleanup(): void {
  if (currentStrategy && typeof currentStrategy.destroy === 'function') {
    currentStrategy.destroy();
  }
  if (eventEmitter) {
    eventEmitter.removeAllListeners();
  }
  isInitialized = false;
  activeMode = 'development';
  proxyEnv = {};
  currentStrategy = null;
  eventEmitter = undefined;
}

const enviumTarget: any = { init: initialize };

function createEnviumProxy(): any {
  return new Proxy(enviumTarget, {
    get(_target, prop: string | symbol) {
      if (prop === 'init') return initialize;
      if (prop === 'isInitialized') return isInitialized;
      if (prop === 'activeMode') return activeMode;
      if (prop === 'env') return envium;

      if (prop === 'on') {
        return (event: string, listener: (...args: any[]) => void) => eventEmitter?.on(event, listener);
      }
      if (prop === 'off') {
        return (event: string, listener?: (...args: any[]) => void) => eventEmitter?.off(event, listener!);
      }
      if (prop === 'emit') {
        return (event: string, ...args: any[]) => eventEmitter?.emit(event, ...args) ?? false;
      }
      if (prop === 'onChange') {
        return (keys: string | string[], listener: (changes: any) => void) => {
          if (!eventEmitter) return;
          const keysToWatch = Array.isArray(keys) ? keys : [keys];
          eventEmitter.on('change', (event: any) => {
            const hasRelevantChange = event.keys.some((key: string) =>
              keysToWatch.some((watchKey: string) => key.includes(watchKey))
            );
            if (hasRelevantChange) listener(event);
          });
        };
      }
      if (prop === 'destroy') return cleanup;

      if (prop === Symbol.toPrimitive) {
        return (hint: string) => {
          if (hint === 'number') return NaN;
          if (hint === 'string') return isInitialized ? '[Envium: Initialized]' : '[Envium: Uninitialized]';
          return isInitialized ? '[Envium: Initialized]' : '[Envium: Uninitialized]';
        };
      }

      if (prop === Symbol.for('nodejs.util.inspect.custom')) {
        return () => {
          if (!isInitialized) return '[Envium: Uninitialized]';
          return activeMode === 'production' ? {} : proxyEnv;
        };
      }

      if (isEnvVar(prop)) {
        if (!isInitialized) {
          throw new Error('[Envium] Not initialized! Call envium.init() before accessing env variables.');
        }
        return proxyEnv[prop];
      }

      return Reflect.get(enviumTarget, prop);
    },

    set(_target, prop: string | symbol, value: any) {
      if (prop === 'isInitialized' || prop === 'activeMode') {
        throw new TypeError(`[Envium] Cannot assign to read-only property '${String(prop)}'`);
      }
      if (isEnvVar(prop) && isInitialized) {
        proxyEnv[prop] = value;
        return true;
      }
      return Reflect.set(enviumTarget, prop, value);
    },

    has(_target, prop: string | symbol) {
      if (RESERVED_PROPS.has(prop)) return true;
      if (isInitialized && proxyEnv) return prop in proxyEnv;
      return false;
    },

    ownKeys() {
      if (!isInitialized || !proxyEnv) return ['init', 'isInitialized', 'activeMode'];
      const envKeys = Reflect.ownKeys(proxyEnv);
      const reservedKeys: (string | symbol)[] = [
        'init', 'isInitialized', 'activeMode', 'on', 'off', 'emit', 'onChange', 'destroy', 'env',
      ];
      return [...new Set([...envKeys, ...reservedKeys])];
    },

    getOwnPropertyDescriptor(_target, prop: string | symbol) {
      if (prop === 'isInitialized') {
        return { configurable: true, enumerable: true, get: () => isInitialized, set: undefined };
      }
      if (prop === 'activeMode') {
        return { configurable: true, enumerable: true, get: () => activeMode, set: undefined };
      }
      if (prop === 'init' || prop === 'on' || prop === 'off' || prop === 'emit' || prop === 'onChange' || prop === 'destroy' || prop === 'env') {
        return undefined;
      }
      if (isInitialized && proxyEnv) {
        return Object.getOwnPropertyDescriptor(proxyEnv, prop) ?? undefined;
      }
      return undefined;
    },
  });
}

const envium: any = createEnviumProxy();

export { envium };

/** Backward compat: `env` is the same as `envium` */
export const env = envium;

/** Backward compat: standalone `init()` function */
export const init = initialize;

/** Backward compat: default export */
export default envium;

// Utility exports for manual testing and advanced use cases
export { autoGroupEnvData } from './utils/envSerializer.js';
export { serializeEnv, serializeFlatEnv } from './utils/envSerializer.js';

export type {
  EnvData,
  EnvValue,
  EnvGroup,
  EnvChanges,
  EnvProxy,
  EnviumConfig,
  SchemaNode,
  FieldSpec,
  FieldDefinition,
  FieldType,
  ParseResult,
  ParseMetadata,
  InferSchema,
  SchemaField,
} from './types/index.js';

export { defineSchema } from './types/index.js';
