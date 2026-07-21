import { describe, it, expect } from 'vitest';
import { autoGroupEnvData, serializeEnv, serializeFlatEnv } from '../../src/utils/envSerializer';

describe('autoGroupEnvData', () => {
  it('should group flat vars by common prefix', () => {
    const input = {
      AWS_ACCESS_KEY_ID: 'abc123',
      AWS_SECRET_ACCESS_KEY: 'secret456',
      AWS_REGION: 'us-east-1',
      SENTRY_DSN: 'https://sentry.io/123',
      PORT: '3000',
    };

    const result = autoGroupEnvData(input as any);

    // AWS vars should be grouped
    expect(result.AWS).toBeDefined();
    expect((result.AWS as any).ACCESS_KEY_ID).toBe('abc123');
    expect((result.AWS as any).SECRET_ACCESS_KEY).toBe('secret456');
    expect((result.AWS as any).REGION).toBe('us-east-1');

    // SENTRY has only 1 var, min group size is 2 → stays flat
    expect((result as any).SENTRY).toBeUndefined();
    expect((result as any).SENTRY_DSN).toBe('https://sentry.io/123');

    // PORT has no underscore → stays flat
    expect(result.PORT).toBe('3000');
  });

  it('should keep flat vars with singleton prefixes as flat (minGroupSize=2)', () => {
    const input = {
      DATABASE_URL: 'postgres://localhost',
      APP_NAME: 'myapp',
    };

    const result = autoGroupEnvData(input as any);

    // DATABASE has only 1 var, stays flat
    expect((result as any).DATABASE).toBeUndefined();
    expect((result as any).DATABASE_URL).toBe('postgres://localhost');
    expect(result.APP_NAME).toBe('myapp');
  });

  it('should not group vars that are already grouped', () => {
    const input = {
      AWS: { ACCESS_KEY_ID: 'abc', REGION: 'us-west-2' },
      NODE_ENV: 'development',
    };

    const result = autoGroupEnvData(input as any);

    // Already grouped AWS should remain a group
    expect(result.AWS).toBeDefined();
    expect((result.AWS as any).ACCESS_KEY_ID).toBe('abc');
    expect(result.NODE_ENV).toBe('development');
  });

  it('should respect custom minGroupSize', () => {
    const input = {
      SENTRY_DSN: 'https://sentry.io/123',
      SENTRY_ENV: 'production',
      LOG_LEVEL: 'debug',
    };

    const result3 = autoGroupEnvData(input as any, 3);
    // SENTRY has only 2 vars, min is 3 → stays flat
    expect((result3 as any).SENTRY).toBeUndefined();
    expect((result3 as any).SENTRY_DSN).toBe('https://sentry.io/123');

    const result2 = autoGroupEnvData(input as any, 2);
    // SENTRY has 2 vars, min is 2 → grouped
    expect((result2 as any).SENTRY).toBeDefined();
    expect((result2 as any).SENTRY_DSN).toBeUndefined();
    expect((result2 as any).SENTRY.DSN).toBe('https://sentry.io/123');
  });

  it('should handle empty objects', () => {
    const result = autoGroupEnvData({});
    expect(result).toEqual({});
  });

  it('should handle vars with multiple underscores (only first underscore splits)', () => {
    const input = {
      MY_VAR_WITH_MANY_PARTS: 'value',
      MY_OTHER: 'other',
    };

    const result = autoGroupEnvData(input as any);

    expect(result.MY).toBeDefined();
    expect((result.MY as any).VAR_WITH_MANY_PARTS).toBe('value');
    expect((result.MY as any).OTHER).toBe('other');
  });

  it('should handle mixed already-grouped and flat vars', () => {
    const input = {
      DATABASE: { HOST: 'localhost', PORT: 5432 },
      DATABASE_URL: 'postgres://localhost',
      NODE_ENV: 'production',
    };

    const result = autoGroupEnvData(input as any);

    // DATABASE is already a group, keep it
    expect(result.DATABASE).toBeDefined();
    expect((result.DATABASE as any).HOST).toBe('localhost');

    // DATABASE_URL has prefix DATABASE but only 1 flat → stays flat
    expect((result as any).DATABASE_URL).toBe('postgres://localhost');
  });
});

describe('serializeEnv', () => {
  it('should serialize flat keys as KEY=VALUE', () => {
    const data = { PORT: 3000, HOST: 'localhost' };
    const result = serializeEnv(data as any);

    expect(result).toContain('PORT=3000');
    expect(result).toContain('HOST=localhost');
  });

  it('should serialize groups as <GROUP> blocks', () => {
    const data = {
      AWS: { ACCESS_KEY_ID: 'abc', REGION: 'us-east-1' },
    };

    const result = serializeEnv(data as any);

    expect(result).toContain('<AWS>');
    expect(result).toContain('ACCESS_KEY_ID=abc');
    expect(result).toContain('REGION=us-east-1');
    expect(result).toContain('</AWS>');
  });

  it('should serialize mixed flat and grouped data', () => {
    const data = {
      NODE_ENV: 'development',
      AWS: { REGION: 'us-east-1' },
    };

    const result = serializeEnv(data as any);

    // Flat keys first
    expect(result.indexOf('NODE_ENV')).toBeLessThan(result.indexOf('<AWS>'));
    expect(result).toContain('<AWS>');
    expect(result).toContain('</AWS>');
  });

  it('should handle values with spaces by quoting', () => {
    const data = { 
      NAME: 'my app', 
      URL: 'http://example.com?q=test',
    };

    const result = serializeEnv(data as any);
    expect(result).toContain('NAME="my app"');
    expect(result).toContain('URL=http://example.com?q=test');
  });

  it('should handle empty data', () => {
    expect(serializeEnv({})).toBe('\n');
  });
});

describe('serializeFlatEnv', () => {
  it('should flatten grouped data into flat KEY=VALUE', () => {
    const data = {
      AWS: { ACCESS_KEY_ID: 'abc', REGION: 'us-east-1' },
      PORT: 3000,
    };

    const result = serializeFlatEnv(data as any);

    expect(result).toContain('AWS_ACCESS_KEY_ID=abc');
    expect(result).toContain('AWS_REGION=us-east-1');
    expect(result).toContain('PORT=3000');
  });

  it('should handle deeply nested groups', () => {
    const data = {
      AWS: { ACCESS: { KEY: { ID: 'deep-secret' } } },
    };

    const result = serializeFlatEnv(data as any);

    expect(result).toContain('AWS_ACCESS_KEY_ID=deep-secret');
  });

  it('should handle empty data', () => {
    expect(serializeFlatEnv({})).toBe('\n');
  });

  it('should handle values with spaces by quoting', () => {
    const data = {
      APP: { NAME: 'My Cool App' },
    };

    const result = serializeFlatEnv(data as any);

    expect(result).toContain('APP_NAME="My Cool App"');
  });
});
