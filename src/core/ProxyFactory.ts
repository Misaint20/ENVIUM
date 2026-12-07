import type { EnvData, IStrategy, RedactRule } from '../types/index.js';
import { EnviumSecurityError } from '../errors.js';
import { createRedactor, redactTree } from '../utils/redact.js';
import { isSafeKeyShape, safeDelete, safeGet, safeSet } from '../utils/safeObject.js';

export interface ProxyOptions {
  /** Redaction rule for inspect/toJSON. Defaults to the secret-name heuristic. */
  redact?: RedactRule;
}

interface ProxyContext {
  root: EnvData;
  path: string[];
  canMutate: boolean;
  isSensitive: (key: string) => boolean;
  cache: WeakMap<object, unknown>;
  strategy: IStrategy;
}

function isGroup(value: unknown): value is EnvData {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Creates proxies for environment data. Nested proxies are cached per object so
 * repeated access does not allocate new proxies. In production (`canMutate`
 * false) every `set` and `delete` throws, and inspect output is redacted.
 */
export class ProxyFactory {
  static createRootProxy(data: EnvData, strategy: IStrategy, options: ProxyOptions = {}): EnvData {
    return ProxyFactory.createNestedProxy(data, strategy, options);
  }

  static createNestedProxy(data: EnvData, strategy: IStrategy, options: ProxyOptions = {}): EnvData {
    const context: ProxyContext = {
      root: data,
      path: [],
      // Older custom strategies may omit the flag; treat them as mutable.
      canMutate: strategy.canMutate !== false,
      isSensitive: createRedactor(options.redact),
      cache: new WeakMap(),
      strategy,
    };

    return ProxyFactory.wrap(data, context);
  }

  private static wrap(target: EnvData, context: ProxyContext): EnvData {
    return new Proxy(target, {
      get(object, property: string | symbol) {
        if (property === Symbol.for('nodejs.util.inspect.custom')) {
          return () => redactTree(object, context.isSensitive);
        }

        if (property === 'toJSON') {
          return () => redactTree(object, context.isSensitive);
        }

        if (typeof property === 'symbol') {
          return Reflect.get(object, property);
        }

        if (!isSafeKeyShape(property)) return undefined;

        const value = safeGet(object, property);

        if (isGroup(value)) {
          const cached = context.cache.get(value);
          if (cached !== undefined) return cached;

          const nested = ProxyFactory.wrap(value, {
            ...context,
            path: [...context.path, property],
          });
          context.cache.set(value, nested);
          return nested;
        }

        return value;
      },

      set(object, property: string | symbol, value: unknown) {
        if (typeof property !== 'string') return false;
        if (!context.canMutate) {
          throw new TypeError(
            `[Envium] Cannot assign '${property}': environment is read-only in production mode.`
          );
        }
        if (!isSafeKeyShape(property)) {
          throw new EnviumSecurityError(`Unsafe environment key rejected: '${property.slice(0, 32)}'.`);
        }

        safeSet(object, property, value);
        context.strategy.apply(process.env, context.root);
        return true;
      },

      deleteProperty(object, property: string | symbol) {
        if (typeof property !== 'string') return false;
        if (!context.canMutate) {
          throw new TypeError(
            `[Envium] Cannot delete '${property}': environment is read-only in production mode.`
          );
        }

        safeDelete(object, property);
        context.strategy.apply(process.env, context.root);
        return true;
      },

      defineProperty(object, property: string | symbol, descriptor: PropertyDescriptor) {
        if (typeof property !== 'string') return false;
        if (!context.canMutate) {
          throw new TypeError(
            `[Envium] Cannot define '${property}': environment is read-only in production mode.`
          );
        }
        if (!isSafeKeyShape(property)) {
          throw new EnviumSecurityError(`Unsafe environment key rejected: '${property.slice(0, 32)}'.`);
        }

        const defined = Reflect.defineProperty(object, property, {
          ...descriptor,
          configurable: true,
          enumerable: true,
        });
        if (defined) context.strategy.apply(process.env, context.root);
        return defined;
      },

      setPrototypeOf(object, prototype: object | null) {
        if (!context.canMutate) {
          throw new TypeError('[Envium] Cannot change the prototype: environment is read-only in production mode.');
        }
        return Reflect.setPrototypeOf(object, prototype);
      },

      has(object, property: string | symbol) {
        if (typeof property === 'symbol') return Reflect.has(object, property);
        return isSafeKeyShape(property) && Object.prototype.hasOwnProperty.call(object, property);
      },

      ownKeys(object) {
        return Reflect.ownKeys(object);
      },

      getOwnPropertyDescriptor(object, property: string | symbol) {
        if (property === Symbol.for('nodejs.util.inspect.custom')) {
          return {
            configurable: true,
            enumerable: false,
            value: () => redactTree(object, context.isSensitive),
            writable: true,
          };
        }

        return Object.getOwnPropertyDescriptor(object, property);
      },
    });
  }

  /**
   * Wraps a data proxy with event-emitter methods. Emitter methods never hide
   * environment keys that exist with the same name.
   */
  static createEventedProxy(data: EnvData, strategy: IStrategy, eventEmitter?: unknown): EnvData {
    const dataProxy = ProxyFactory.createRootProxy(data, strategy);
    const emitter = eventEmitter as Record<string, unknown> | undefined;

    if (!emitter) return dataProxy;

    return new Proxy(dataProxy, {
      get(target, property: string | symbol) {
        if (property === Symbol.for('nodejs.util.inspect.custom')) {
          return () => target;
        }

        if (typeof property === 'string' && !Object.prototype.hasOwnProperty.call(target, property)) {
          const candidate = emitter[property];
          if (typeof candidate === 'function') return candidate.bind(emitter);
        }

        return Reflect.get(target, property);
      },
    });
  }
}
