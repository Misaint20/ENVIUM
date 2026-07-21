import { IStrategy } from './Strategy';
import { EnvData } from '../types';
import { Injector } from '../core/Injector';

export class ProdStrategy implements IStrategy {
  apply(target: NodeJS.ProcessEnv, data: EnvData): void {
    try {
      Injector.inject(target, data, {
        writable: false,
        configurable: false,
      });
    } catch (e: any) {
      if (e.code === 'ERR_INVALID_OBJECT_DEFINE_PROPERTY') {
        // Node.js 19+ enforces writable:true/configurable:true on process.env.
        // Fall back to regular assignment — still secure via proxy-level readonly
        // enforcement (set trap blocks mutation via envium.X.Y = value).
        const flattened = Injector.flatten(data);
        for (const key in flattened) {
          if (Object.prototype.hasOwnProperty.call(flattened, key)) {
            (target as any)[key] = flattened[key];
          }
        }
      } else {
        throw e;
      }
    }
  }
}
