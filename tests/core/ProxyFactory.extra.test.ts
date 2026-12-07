import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { ProxyFactory } from '../../src/core/ProxyFactory.js';
import { EnviumSecurityError } from '../../src/errors.js';
import type { EnvData, IStrategy } from '../../src/types/index.js';

function strategy(canMutate: boolean): IStrategy & { apply: ReturnType<typeof vi.fn> } {
  return {
    canMutate,
    apply: vi.fn(),
    destroy: vi.fn(),
  };
}

function asRecord(proxy: EnvData): Record<string, unknown> {
  return proxy as unknown as Record<string, unknown>;
}

describe('ProxyFactory mutation traps', () => {
  it('rejects set, delete, defineProperty and prototype changes in production', () => {
    const proxy = ProxyFactory.createRootProxy({ PORT: 3000, NESTED: { VALUE: 1 } }, strategy(false));

    expect(() => {
      asRecord(proxy).PORT = 4000;
    }).toThrow(/read-only/);
    expect(() => {
      delete asRecord(proxy).PORT;
    }).toThrow(/read-only/);
    expect(() => {
      Object.defineProperty(proxy, 'PORT', { value: 1 });
    }).toThrow(/read-only/);
    expect(() => {
      Object.setPrototypeOf(proxy, null);
    }).toThrow(/read-only/);
    expect(() => {
      asRecord(proxy).NESTED = {};
    }).toThrow(/read-only/);
  });

  it('supports delete, defineProperty and prototype changes in development', () => {
    const devStrategy = strategy(true);
    const proxy = ProxyFactory.createRootProxy({ PORT: 3000 }, devStrategy);

    Object.defineProperty(proxy, 'HOST', { value: 'localhost', enumerable: true });
    expect(asRecord(proxy).HOST).toBe('localhost');
    expect(delete asRecord(proxy).PORT).toBe(true);
    expect(asRecord(proxy).PORT).toBeUndefined();
    Object.setPrototypeOf(proxy, null);
    expect(devStrategy.apply).toHaveBeenCalled();

    expect(() => Object.defineProperty(proxy, Symbol('symbol'), { value: 1 })).toThrow(TypeError);
    expect(() => {
      asRecord(proxy).bad = 1;
    }).not.toThrow();
  });

  it('rejects unsafe keys on mutation', () => {
    const proxy = ProxyFactory.createRootProxy({}, strategy(true));

    expect(() => {
      Object.defineProperty(proxy, '__proto__', { value: {} });
    }).toThrow(EnviumSecurityError);
    expect(() => {
      asRecord(proxy).__proto__ = {};
    }).toThrow(EnviumSecurityError);
  });

  it('honors custom redaction rules and toJSON', () => {
    const data = { PASSWORD: 'one', CUSTOM: 'two', SAFE: 'three' };

    const byArray = ProxyFactory.createRootProxy(data, strategy(true), { redact: ['PASSWORD'] });
    expect(
      (byArray as unknown as Record<symbol, () => unknown>)[Symbol.for('nodejs.util.inspect.custom')]?.()
    ).toEqual({ PASSWORD: '***', CUSTOM: 'two', SAFE: 'three' });

    const byRegex = ProxyFactory.createRootProxy(data, strategy(true), { redact: /^CUSTOM$/ });
    expect(
      (byRegex as unknown as Record<symbol, () => unknown>)[Symbol.for('nodejs.util.inspect.custom')]?.()
    ).toEqual({ PASSWORD: 'one', CUSTOM: '***', SAFE: 'three' });

    const byFunction = ProxyFactory.createRootProxy(data, strategy(true), {
      redact: (key) => key === 'SAFE',
    });
    expect(JSON.parse(JSON.stringify(byFunction))).toEqual({
      PASSWORD: 'one',
      CUSTOM: 'two',
      SAFE: '***',
    });
  });

  it('does not shadow data keys in the evented proxy', () => {
    const emitter = new EventEmitter();
    const proxy = ProxyFactory.createEventedProxy({ on: 'env-value' } as EnvData, strategy(true), emitter);

    expect(asRecord(proxy).on).toBe('env-value');

    const plain = ProxyFactory.createEventedProxy({ PORT: 1 } as EnvData, strategy(true));
    expect(asRecord(plain).on).toBeUndefined();
  });

  it('returns raw values for symbols and arrays', () => {
    const proxy = ProxyFactory.createRootProxy({ LIST: [1, 2], NIL: null } as unknown as EnvData, strategy(true));
    expect(Reflect.get(proxy, Symbol.iterator)).toBeUndefined();
    expect(asRecord(proxy).LIST).toEqual([1, 2]);
    expect(asRecord(proxy).NIL).toBeNull();
  });
});
