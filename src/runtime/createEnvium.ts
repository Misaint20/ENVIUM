import { EventEmitter } from 'node:events';
import type {
  EnvChanges,
  EnvData,
  EnvGroup,
  Envium,
  EnviumConfig,
  EnviumLogger,
  EnviumSchema,
  EnviumMode,
  EnvValue,
  IStrategy,
  SchemaNode,
} from '../types/index.js';
import { buildEnvData, loadEnvFiles } from '../config/load.js';
import { Injector } from '../core/Injector.js';
import { ProxyFactory } from '../core/ProxyFactory.js';
import { DevStrategy } from '../security/DevStrategy.js';
import { ProdStrategy } from '../security/ProdStrategy.js';
import { createConsoleLogger, resolveLogger, silentLogger } from '../logger.js';
import { attachHotReload } from './hotReload.js';
import { createEnviumApiProxy, type ApiController } from './proxy.js';
import { createRedactor, redactTree } from '../utils/redact.js';
import { getNestedValue } from '../utils/flattening/path.js';
import { isPlainObject, safeDelete, safeSet } from '../utils/safeObject.js';
import { EnviumConfigError } from '../errors.js';

class Runtime<T extends SchemaNode> implements ApiController<T> {
  private initialized = false;
  private mode: EnviumMode = 'development';
  private config: EnviumConfig<T> = {};
  private currentData: EnvData = {};
  private proxy: EnvData | null = null;
  private strategy: IStrategy | null = null;
  private emitter: EventEmitter | null = null;
  private logger: EnviumLogger = silentLogger;
  private detachHotReload: (() => void) | null = null;
  private api: Envium<T> | null = null;

  get isInitialized(): boolean {
    return this.initialized;
  }

  get activeMode(): EnviumMode {
    return this.mode;
  }

  get dataProxy(): EnvData | null {
    return this.proxy;
  }

  self(): Envium<T> {
    if (!this.api) this.api = createEnviumApiProxy(this);
    return this.api;
  }

  inspect(): EnvData {
    if (!this.initialized) return {};
    return redactTree(this.currentData, createRedactor(this.config.redact));
  }

  init(config: EnviumConfig<T> = {}): void {
    if (this.initialized) {
      this.logger.warn('Already initialized. Call destroy() before re-initializing.');
      return;
    }

    const explicitLogger = config.logger !== undefined;
    const preliminaryMode: EnviumMode =
      config.mode ?? (process.env.NODE_ENV === 'production' ? 'production' : 'development');

    this.logger = explicitLogger
      ? resolveLogger(config.logger)
      : createConsoleLogger({ silent: preliminaryMode === 'production' });

    const loaded = loadEnvFiles(config, this.logger);
    this.mode = loaded.mode;
    this.config = config;

    if (!explicitLogger && loaded.mode === 'production') {
      this.logger = silentLogger;
    }

    const data = buildEnvData(loaded, config);
    const processEnvMode = config.processEnv ?? 'none';

    const strategy: IStrategy =
      this.mode === 'production'
        ? new ProdStrategy({ injectProcessEnv: processEnvMode === 'write' })
        : new DevStrategy(loaded.path, {
            logger: this.logger,
            injectProcessEnv: processEnvMode === 'write',
            watch: config.watch !== false,
            ...(config.limits === undefined ? {} : { limits: config.limits }),
            ...(config.onDuplicate === undefined ? {} : { onDuplicate: config.onDuplicate }),
          });

    strategy.apply(process.env, data);

    if (processEnvMode === 'write' && this.mode !== 'production') {
      Injector.createFlatAliases(data, process.env);
    }

    this.strategy = strategy;
    this.currentData = data;
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(50);
    this.proxy = ProxyFactory.createRootProxy(data, strategy, {
      ...(config.redact === undefined ? {} : { redact: config.redact }),
    });

    if (this.mode !== 'production' && config.watch !== false && strategy instanceof DevStrategy) {
      this.detachHotReload = attachHotReload<T>({
        strategy,
        config,
        logger: this.logger,
        getData: () => this.currentData,
        replaceData: (next) => this.replaceData(next),
        emit: (event) => this.emitChange(event),
      });
    }

    this.initialized = true;
  }

  private replaceData(next: EnvData): void {
    for (const key of Object.keys(this.currentData)) {
      safeDelete(this.currentData, key);
    }
    for (const key of Object.keys(next)) {
      const value = next[key];
      if (value !== undefined) safeSet(this.currentData, key, value);
    }
  }

  private emitChange(event: EnvChanges<T>): void {
    if (!this.emitter) return;
    this.emitter.emit('change', event);
    this.emitter.emit('reload', event);
  }

  on(event: string, listener: (...args: unknown[]) => void): void {
    this.emitter?.on(event, listener);
  }

  off(event: string, listener?: (...args: unknown[]) => void): void {
    if (!listener) {
      this.emitter?.removeAllListeners(event);
      return;
    }
    this.emitter?.off(event, listener);
  }

  emit(event: string, ...args: unknown[]): boolean {
    return this.emitter?.emit(event, ...args) ?? false;
  }

  onChange(keys: string | string[], listener: (event: EnvChanges<T>) => void): void {
    if (!this.emitter) return;

    const watched = Array.isArray(keys) ? keys : [keys];
    this.emitter.on('change', (event: EnvChanges<T>) => {
      const relevant = event.keys.some((key) =>
        watched.some((watchKey) => key.includes(watchKey))
      );
      if (relevant) listener(event);
    });
  }

  reveal(path: string): EnvValue | EnvGroup | undefined {
    if (!this.initialized) return undefined;
    const value = getNestedValue(this.currentData, path.split('.'));
    // Return a clone so callers cannot mutate the live tree through `reveal`.
    if (isPlainObject(value)) return structuredClone(value) as EnvGroup;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }
    return undefined;
  }

  destroy(): void {
    this.detachHotReload?.();
    this.detachHotReload = null;

    this.strategy?.destroy();
    this.strategy = null;

    this.emitter?.removeAllListeners();
    this.emitter = null;

    this.initialized = false;
    this.mode = 'development';
    this.currentData = {};
    this.proxy = null;
    this.config = {};
    this.api = null;
    this.logger = silentLogger;
  }
}

/**
 * Creates an isolated Envium instance. Passing a config initializes it
 * immediately; without config the returned proxy must be initialized with
 * `init()`.
 *
 * @example
 * ```ts
 * const env = createEnvium({ schema, watch: true });
 * console.log(env.SERVER.PORT);
 * ```
 */
export function createEnvium<T extends SchemaNode>(config: EnviumConfig<T>): Envium<T>;
export function createEnvium<T extends object = EnviumSchema>(): Envium<T>;
export function createEnvium(config?: EnviumConfig): Envium<SchemaNode> {
  const runtime = new Runtime<SchemaNode>();
  const api = runtime.self();

  if (config !== undefined) runtime.init(config);

  return api;
}

export { EnviumConfigError };
