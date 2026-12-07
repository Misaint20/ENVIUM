import type {
  EnvChanges,
  EnvData,
  EnvGroup,
  EnvValue,
  Envium,
  EnviumConfig,
  EnviumMode,
  SchemaNode,
} from '../types/index.js';

export const API_METHODS = [
  'init',
  'destroy',
  'reveal',
  'on',
  'off',
  'emit',
  'onChange',
  'isInitialized',
  'activeMode',
  'env',
] as const;

const INSPECT = Symbol.for('nodejs.util.inspect.custom');

export interface ApiController<T extends SchemaNode> {
  readonly isInitialized: boolean;
  readonly activeMode: EnviumMode;
  readonly dataProxy: EnvData | null;
  init(config?: EnviumConfig<T>): void;
  destroy(): void;
  reveal(path: string): EnvValue | EnvGroup | undefined;
  on(event: string, listener: (...args: unknown[]) => void): void;
  off(event: string, listener?: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): boolean;
  onChange(keys: string | string[], listener: (event: EnvChanges<T>) => void): void;
  inspect(): EnvData;
  self(): Envium<T>;
}

/**
 * Builds the unified `envium` proxy: methods and read-only state coexist with
 * environment keys, and mutations are delegated to the data proxy so the
 * production immutability guard always applies.
 */
export function createEnviumApiProxy<T extends SchemaNode>(controller: ApiController<T>): Envium<T> {
  const target: Record<string, unknown> = {};

  const methods: Record<string, unknown> = {
    init: (config?: EnviumConfig<T>) => controller.init(config),
    destroy: () => controller.destroy(),
    reveal: (path: string) => controller.reveal(path),
    on: (event: string, listener: (...args: unknown[]) => void) => controller.on(event, listener),
    off: (event: string, listener?: (...args: unknown[]) => void) => controller.off(event, listener),
    emit: (event: string, ...args: unknown[]) => controller.emit(event, ...args),
    onChange: (keys: string | string[], listener: (event: EnvChanges<T>) => void) =>
      controller.onChange(keys, listener),
  };

  return new Proxy(target, {
    get(_target, property: string | symbol) {
      if (property === Symbol.toPrimitive) {
        return (hint: string) => {
          if (hint === 'number') return Number.NaN;
          return controller.isInitialized ? '[Envium: Initialized]' : '[Envium: Uninitialized]';
        };
      }

      if (property === INSPECT) {
        return () => controller.inspect();
      }

      if (property === 'toJSON') {
        return () => controller.inspect();
      }

      if (property === 'then') return undefined;

      if (typeof property !== 'string') return undefined;

      if (property === 'isInitialized') return controller.isInitialized;
      if (property === 'activeMode') return controller.activeMode;
      if (property === 'env') return controller.self();

      if (Object.prototype.hasOwnProperty.call(methods, property)) {
        return methods[property];
      }

      if (!controller.isInitialized) {
        throw new Error(`[Envium] Not initialized! Call envium.init() before accessing '${property}'.`);
      }

      return controller.dataProxy?.[property];
    },

    set(_target, property: string | symbol, value: unknown) {
      if (property === 'isInitialized' || property === 'activeMode' || property === 'env') {
        throw new TypeError(`[Envium] Cannot assign to read-only property '${String(property)}'`);
      }

      if (typeof property !== 'string' || property.length === 0) {
        throw new TypeError(`[Envium] Invalid property assignment '${String(property)}'`);
      }

      if (!controller.isInitialized || !controller.dataProxy) {
        throw new Error(`[Envium] Not initialized! Call envium.init() before assigning '${property}'.`);
      }

      (controller.dataProxy as Record<string, unknown>)[property] = value;
      return true;
    },

    has(_target, property: string | symbol) {
      if (typeof property !== 'string') return false;
      if ((API_METHODS as readonly string[]).includes(property)) return true;
      if (!controller.isInitialized || !controller.dataProxy) return false;
      return property in controller.dataProxy;
    },

    ownKeys() {
      if (!controller.isInitialized || !controller.dataProxy) {
        return [...API_METHODS];
      }

      const dataKeys = Reflect.ownKeys(controller.dataProxy).filter(
        (key): key is string => typeof key === 'string'
      );
      return [...new Set([...API_METHODS, ...dataKeys])];
    },

    getOwnPropertyDescriptor(_target, property: string | symbol) {
      if (typeof property !== 'string') return undefined;

      if ((API_METHODS as readonly string[]).includes(property)) {
        const value = property === 'isInitialized'
          ? controller.isInitialized
          : property === 'activeMode'
            ? controller.activeMode
            : property === 'env'
              ? controller.self()
              : methods[property];

        return { configurable: true, enumerable: false, value, writable: false };
      }

      if (!controller.isInitialized || !controller.dataProxy) return undefined;

      const descriptor = Object.getOwnPropertyDescriptor(controller.dataProxy, property);
      if (descriptor) return descriptor;

      return undefined;
    },
  }) as unknown as Envium<T>;
}
