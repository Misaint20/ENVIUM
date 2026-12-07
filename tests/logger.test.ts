import { describe, it, expect, vi, afterEach } from 'vitest';
import { createConsoleLogger, resolveLogger, silentLogger } from '../src/logger.js';
import { resolveLimits, DEFAULT_LIMITS } from '../src/limits.js';
import { EnviumConfigError } from '../src/errors.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logger', () => {
  it('silences every method when requested', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const logger = createConsoleLogger({ silent: true });
    logger.debug('a');
    logger.info('b');
    logger.warn('c');
    logger.error('d');

    expect(debug).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('prefixes console output and supports multiple arguments', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const logger = createConsoleLogger();
    logger.info('hello');
    logger.warn('a', 1);

    expect(info).toHaveBeenCalledWith('[Envium] hello');
    expect(warn).toHaveBeenCalledWith('[Envium]', 'a', 1);
  });

  it('resolves partial and missing loggers', () => {
    expect(resolveLogger()).toBe(silentLogger);
    expect(resolveLogger({}).warn('x')).toBeUndefined();

    const warn = vi.fn();
    const logger = resolveLogger({ warn });
    logger.warn('message');
    expect(warn).toHaveBeenCalledWith('message');
    expect(silentLogger.debug('ignored')).toBeUndefined();
    expect(silentLogger.info('ignored')).toBeUndefined();
    expect(silentLogger.error('ignored')).toBeUndefined();
  });
});

describe('limits', () => {
  it('returns defaults when no limits are provided', () => {
    expect(resolveLimits()).toEqual(DEFAULT_LIMITS);
  });

  it('merges valid overrides', () => {
    expect(resolveLimits({ maxVars: 5, maxDepth: 2 })).toMatchObject({ maxVars: 5, maxDepth: 2 });
  });

  it('rejects invalid limits with a coded config error', () => {
    for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
      expect(() => resolveLimits({ maxFileBytes: value })).toThrow(EnviumConfigError);
    }
    expect(() => resolveLimits({ maxVars: '10' as never })).toThrow(EnviumConfigError);
  });
});
