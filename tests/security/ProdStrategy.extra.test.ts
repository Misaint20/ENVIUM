import { describe, it, expect, afterEach } from 'vitest';
import { ProdStrategy } from '../../src/security/ProdStrategy.js';

const KEY = 'ENVIUM_PROD_STRATEGY_KEY';

afterEach(() => {
  delete process.env[KEY];
});

describe('ProdStrategy options', () => {
  it('does not mutate process.env when injection is disabled', () => {
    const strategy = new ProdStrategy({ injectProcessEnv: false });
    strategy.apply(process.env, { [KEY]: 'hidden' });
    expect(process.env[KEY]).toBeUndefined();
    expect(strategy.canMutate).toBe(false);
    expect(() => strategy.destroy()).not.toThrow();
  });

  it('injects into process.env when explicitly enabled', () => {
    const strategy = new ProdStrategy({ injectProcessEnv: true });
    strategy.apply(process.env, { [KEY]: 'visible' });
    expect(process.env[KEY]).toBe('visible');
  });

  it('rethrows unexpected property definition errors', () => {
    const strategy = new ProdStrategy({ injectProcessEnv: true });
    const target = new Proxy({} as NodeJS.ProcessEnv, {
      defineProperty() {
        throw new Error('boom');
      },
    });

    expect(() => strategy.apply(target, { [KEY]: 'x' })).toThrow('boom');
  });
});
