import { EnvData, IStrategy } from '../types/index.js';

export class ProxyFactory {
    static createRootProxy(data: EnvData, strategy: IStrategy): any {
        return this.createNestedProxy(data, strategy);
    }

    static createNestedProxy(data: EnvData, strategy: IStrategy): any {
        return new Proxy(data, {
            get(target, prop: string | symbol) {
                if (prop === Symbol.for('nodejs.util.inspect.custom')) {
                    return () => {
                        return target;
                    };
                }

                const value = target[prop as string];

                if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
                    return ProxyFactory.createNestedProxy(value as EnvData, strategy);
                }

                return value;
            },

            set(target, prop: string | symbol, value: any) {
                if (typeof prop === 'string') {
                    target[prop] = value;
                    strategy.apply(process.env, target);
                    return true;
                }
                return false;
            },

            has(target, prop: string | symbol) {
                return prop in target;
            },

            ownKeys(target) {
                return Reflect.ownKeys(target);
            },

            getOwnPropertyDescriptor(target, prop: string | symbol) {
                if (prop === Symbol.for('nodejs.util.inspect.custom')) {
                    return {
                        configurable: true,
                        enumerable: false,
                        value: () => target,
                        writable: true,
                    };
                }

                return Object.getOwnPropertyDescriptor(target, prop);
            }
        });
    }

    static createEventedProxy(
        data: EnvData,
        strategy: IStrategy,
        eventEmitter?: any
    ): any {
        const dataProxy = this.createRootProxy(data, strategy);

        if (!eventEmitter) {
            return dataProxy;
        }

        return new Proxy(dataProxy, {
            get(target, prop: string | symbol) {
                if (prop === Symbol.for('nodejs.util.inspect.custom')) {
                    return () => target;
                }

                if (typeof prop === 'string' && eventEmitter && typeof eventEmitter[prop] === 'function') {
                    return eventEmitter[prop].bind(eventEmitter);
                }

                return target[prop];
            }
        });
    }
}
