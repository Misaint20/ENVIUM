import { describe, it, expect, vi } from 'vitest';
import { ProxyFactory } from '../../src/core/ProxyFactory';
import { EventEmitter } from 'node:events';

function createMockStrategy() {
  return {
    apply: vi.fn(),
    destroy: vi.fn(),
    on: vi.fn(),
  } as any;
}

describe('ProxyFactory', () => {
  describe('createRootProxy', () => {
    it('should allow reading env vars from the proxy', () => {
      const strategy = createMockStrategy();
      const data = { PORT: 3000, HOST: 'localhost' };
      const proxy = ProxyFactory.createRootProxy(data as any, strategy);

      expect(proxy.PORT).toBe(3000);
      expect(proxy.HOST).toBe('localhost');
    });

    it('should create nested proxies for object values', () => {
      const strategy = createMockStrategy();
      const data = { SERVER: { PORT: 3000, HOST: 'localhost' } };
      const proxy = ProxyFactory.createRootProxy(data as any, strategy);

      expect(proxy.SERVER.PORT).toBe(3000);
      expect(proxy.SERVER.HOST).toBe('localhost');
    });

    it('should allow setting values and apply strategy', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      proxy.PORT = 8080;
      expect(data.PORT).toBe(8080);
      expect(strategy.apply).toHaveBeenCalled();
    });

    it('should handle has trap correctly', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      expect('PORT' in proxy).toBe(true);
      expect('NONEXISTENT' in proxy).toBe(false);
    });

    it('should return ownKeys correctly', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000, HOST: 'localhost' };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      const keys = Object.keys(proxy);
      expect(keys).toContain('PORT');
      expect(keys).toContain('HOST');
      expect(keys.length).toBe(2);
    });

    it('should support custom inspection symbol', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      const inspect = proxy[Symbol.for('nodejs.util.inspect.custom')];
      expect(typeof inspect).toBe('function');
      expect(inspect()).toEqual({ PORT: 3000 });
    });

    it('should return primitive values (non-object) directly', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000, NAME: 'test', ACTIVE: true };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      expect(proxy.PORT).toBe(3000);
      expect(proxy.NAME).toBe('test');
      expect(proxy.ACTIVE).toBe(true);
    });

    it('should return null values directly without wrapping', () => {
      const strategy = createMockStrategy();
      const data: any = { VALUE: null };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      expect(proxy.VALUE).toBeNull();
    });

    it('should return array values directly without wrapping', () => {
      const strategy = createMockStrategy();
      const data: any = { ITEMS: [1, 2, 3] };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      expect(proxy.ITEMS).toEqual([1, 2, 3]);
    });

    it('should reject symbol property sets', () => {
      const strategy = createMockStrategy();
      const data: any = {};
      const proxy = ProxyFactory.createRootProxy(data, strategy);
      const sym = Symbol('test');

      // In strict mode, Proxy set trap returning false throws TypeError
      expect(() => {
        proxy[sym] = 'value';
      }).toThrow(TypeError);

      // The value should NOT have been set on the target
      expect(data[sym as any]).toBeUndefined();
    });

    it('should have correct getOwnPropertyDescriptor for normal props', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      const desc = Object.getOwnPropertyDescriptor(proxy, 'PORT');
      expect(desc).toBeDefined();
      expect(desc!.value).toBe(3000);
    });

    it('should have correct getOwnPropertyDescriptor for Symbol.inspect', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const proxy = ProxyFactory.createRootProxy(data, strategy);

      const sym = Symbol.for('nodejs.util.inspect.custom');
      const desc = Object.getOwnPropertyDescriptor(proxy, sym);
      expect(desc).toBeDefined();
      expect(desc!.configurable).toBe(true);
      expect(desc!.enumerable).toBe(false);
      expect(typeof desc!.value).toBe('function');
    });
  });

  describe('createNestedProxy', () => {
    it('should create nested proxy for deep object access', () => {
      const strategy = createMockStrategy();
      const data: any = { LEVEL1: { LEVEL2: { VALUE: 'deep' } } };
      const proxy = ProxyFactory.createNestedProxy(data, strategy);

      expect(proxy.LEVEL1.LEVEL2.VALUE).toBe('deep');
    });

    it('should allow setting nested values', () => {
      const strategy = createMockStrategy();
      const data: any = { LEVEL1: { LEVEL2: {} } };
      const proxy = ProxyFactory.createNestedProxy(data, strategy);

      proxy.LEVEL1.LEVEL2.VALUE = 'set';
      expect(data.LEVEL1.LEVEL2.VALUE).toBe('set');
    });

    it('should call strategy.apply on nested set', () => {
      const strategy = createMockStrategy();
      const data: any = { LEVEL1: {} };
      const proxy = ProxyFactory.createNestedProxy(data, strategy);

      proxy.LEVEL1.KEY = 'val';
      expect(strategy.apply).toHaveBeenCalled();
    });

    it('should provide custom inspect for nested proxy', () => {
      const strategy = createMockStrategy();
      const data: any = { LEVEL1: { VALUE: 'visible' } };
      const proxy = ProxyFactory.createNestedProxy(data, strategy);

      const nested = proxy.LEVEL1;
      const inspect = nested[Symbol.for('nodejs.util.inspect.custom')];
      expect(typeof inspect).toBe('function');
      expect(inspect()).toEqual({ VALUE: 'visible' });
    });

    it('should redact sensitive keys by default', () => {
      const strategy = createMockStrategy();
      const proxy = ProxyFactory.createNestedProxy({ API_KEY: 'super-secret', PORT: 3000 }, strategy);

      const inspect = proxy[Symbol.for('nodejs.util.inspect.custom')];
      expect(inspect()).toEqual({ API_KEY: '***', PORT: 3000 });
      expect(JSON.parse(JSON.stringify(proxy))).toEqual({ API_KEY: '***', PORT: 3000 });
    });
  });

  describe('createEventedProxy', () => {
    it('should return plain proxy if no eventEmitter provided', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };

      const proxy = ProxyFactory.createEventedProxy(data, strategy, undefined);

      expect(proxy.PORT).toBe(3000);
      expect(typeof proxy.on).toBe('undefined'); // no event methods
    });

    it('should expose event emitter methods when emitter is provided', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const emitter = new EventEmitter();

      const proxy = ProxyFactory.createEventedProxy(data, strategy, emitter);

      expect(typeof proxy.on).toBe('function');
      expect(typeof proxy.emit).toBe('function');
    });

    it('should forward events via proxy methods', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const emitter = new EventEmitter();

      const proxy = ProxyFactory.createEventedProxy(data, strategy, emitter);

      const listener = vi.fn();
      proxy.on('test-event', listener);
      proxy.emit('test-event', 'arg1', 42);

      expect(listener).toHaveBeenCalledWith('arg1', 42);
    });

    it('should still allow env var access alongside event methods', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000, HOST: 'localhost' };
      const emitter = new EventEmitter();

      const proxy = ProxyFactory.createEventedProxy(data, strategy, emitter);

      expect(proxy.PORT).toBe(3000);
      expect(proxy.HOST).toBe('localhost');
      expect(typeof proxy.on).toBe('function');
    });

    it('should provide custom inspect for evented proxy', () => {
      const strategy = createMockStrategy();
      const data: any = { PORT: 3000 };
      const emitter = new EventEmitter();

      const proxy = ProxyFactory.createEventedProxy(data, strategy, emitter);

      const inspect = proxy[Symbol.for('nodejs.util.inspect.custom')];
      expect(typeof inspect).toBe('function');
    });
  });
});
