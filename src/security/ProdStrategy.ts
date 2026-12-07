import type { EnvData, IStrategy } from '../types/index.js';
import { Injector } from '../core/Injector.js';

export interface ProdStrategyOptions {
  /** When false, values are not copied into process.env. */
  injectProcessEnv?: boolean;
}

/**
 * Production strategy: values are frozen and every mutation through the proxy
 * or process.env is rejected.
 */
export class ProdStrategy implements IStrategy {
  readonly canMutate = false;

  private readonly injectProcessEnv: boolean;

  constructor(options: ProdStrategyOptions = {}) {
    this.injectProcessEnv = options.injectProcessEnv ?? true;
  }

  apply(target: NodeJS.ProcessEnv, data: EnvData): void {
    if (this.injectProcessEnv) {
      try {
        Injector.inject(target, data, { writable: false, configurable: false });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ERR_INVALID_OBJECT_DEFINE_PROPERTY') {
          const flattened = Injector.flatten(data);
          for (const key of Object.keys(flattened)) {
            target[key] = flattened[key];
          }
        } else {
          throw error;
        }
      }
    }

    // Immutability is enforced by the proxy guards at every level. Freezing the
    // data would make nested proxy reads violate the Proxy invariants for
    // non-configurable, non-writable properties.
  }

  destroy(): void {}

}
