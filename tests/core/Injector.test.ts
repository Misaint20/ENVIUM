import { describe, it, expect } from 'vitest';
import { Injector } from '../../src/core/Injector.js';
import { addFlatAliasesToData } from '../../src/utils/flattening/index.js';

describe('Injector Engine', () => {
  it('should powerfully flatten scoped hierarchical environment grouping data properly', () => {
    const data = {
      PORT: 3000,
      DATABASE: {
        HOST: 'localhost',
        PORT: 5432
      }
    };
    
    const flattened = Injector.flatten(data as any);
    expect(flattened).toEqual({
      PORT: '3000',
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: '5432'
    });
  });

  it('should orchestrate secured injection locking targets efficiently', () => {
    const target: any = {};
    const data = { API_KEY: 'top-secret' };
    
    Injector.inject(target, data as any, { writable: false, configurable: false });
    
    expect(target.API_KEY).toBe('top-secret');
    
    // Testing Immutability compliance (Fails-fast enforcing security)
    expect(() => {
      target.API_KEY = 'hacked-secret';
    }).toThrow();
  });

  it('should unflatten flat process.env keys into nested schema via unflattenAndMerge (Vercel behavior)', () => {
    // Simulate Vercel/AWS flat layout using a dedicated env object (no global pollution)
    const env: any = {
      FRONTEND_PORT: '80',
      FRONTEND_URL: 'https://production.com'
    };

    const schema: any = {
      FRONTEND: {
        PORT: { type: 'number', required: true },
        URL: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge(
      {},
      schema,
      env
    );

    expect(merged.FRONTEND).toBeDefined();
    expect(merged.FRONTEND.PORT).toBe(80);
    expect(merged.FRONTEND.URL).toBe('https://production.com');
  });

  it('should unflatten flat keys from parsed .env into nested schema (like AWS_ENDPOINT → AWS.ENDPOINT)', () => {
    const parsedData: any = {
      AWS_ENDPOINT: 'http://localhost:4566'
    };

    const schema: any = {
      AWS: {
        ENDPOINT: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge(
      parsedData,
      schema,
      {} // no process.env involvement
    );

    expect(merged.AWS).toBeDefined();
    expect(merged.AWS.ENDPOINT).toBe('http://localhost:4566');
    // Flat key should be consumed/removed during merge
    expect((merged as any).AWS_ENDPOINT).toBeUndefined();
  });

  it('should map unnested flat env keys into grouped schema root', () => {
    const processEnv: any = {
      PORT: '4000',
      NODE_ENV: 'development'
    };

    const schema: any = {
      data: {
        PORT: { type: 'number', required: true },
        NODE_ENV: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge({}, schema, processEnv);

    expect(merged.data).toBeDefined();
    expect(merged.data.PORT).toBe(4000);
    expect(merged.data.NODE_ENV).toBe('development');
  });

  it('should map root key exactly without deleting it', () => {
    const processEnv: any = {
      PORT: '4000'
    };

    const schema: any = {
      PORT: { type: 'number', required: true }
    };

    const merged = Injector.unflattenAndMerge({}, schema, processEnv);

    expect(merged.PORT).toBe(4000);
  });

  it('should preserve parsed .env flat keys into nested results on unflattenAndMerge with schema', () => {
    const parsedData: any = {
      AWS_ENDPOINT: 'http://localhost:4566',
      AWS_REGION: 'us-west-2'
    };

    const schema: any = {
      AWS: {
        ENDPOINT: { type: 'string', required: true },
        REGION: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge(parsedData, schema, {});

    expect(merged.AWS).toBeDefined();
    expect(merged.AWS.ENDPOINT).toBe('http://localhost:4566');
    expect(merged.AWS.REGION).toBe('us-west-2');
    expect(merged.AWS_ENDPOINT).toBeUndefined();
    expect(merged.AWS_REGION).toBeUndefined();
  });

  it('should map plain flat key to group with unique leaf fallback for schema', () => {
    const processEnv: any = {
      AWS_REGION: 'us-east-1',
      REGION: 'should-be-ignored-if-ambiguous'
    };

    const schema: any = {
      AWS: {
        REGION: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge({}, schema, processEnv);

    expect(merged.AWS).toBeDefined();
    expect(merged.AWS.REGION).toBe('us-east-1');

    const merged2 = Injector.unflattenAndMerge({}, schema, { REGION: 'us-east-2' });
    expect(merged2.AWS).toBeDefined();
    expect(merged2.AWS.REGION).toBe('us-east-2');
  });

  it('should not map unrelated process.env flat names with schema when strict mapping is applied', () => {
    const processEnv: any = {
      HOST: 'unrelated-host',
      DATABASE_HOST: 'db-host'
    };

    const schema: any = {
      DATABASE: {
        HOST: { type: 'string', required: true }
      }
    };

    const merged = Injector.unflattenAndMerge({}, schema, processEnv);
    expect(merged.DATABASE).toBeDefined();
    expect(merged.DATABASE.HOST).toBe('db-host');
    // Since fallback is enabled, plain HOST is considered for mapping if unique leaf exists; we avoid phantom top-level HOST
    expect(merged.HOST).toBeUndefined();
  });

  it('should add flat aliases to data for destructuring support', () => {
    const data = {
      AWS: {
        ACCESS: {
          KEY: {
            ID: 'test-id'
          }
        },
        SECRET: {
          ACCESS: {
            KEY: 'test-secret'
          }
        },
        REGION: 'us-east-1'
      }
    };

    const schema: any = {
      AWS: {
        ACCESS: {
          KEY: {
            ID: { type: 'string', required: true }
          }
        },
        SECRET: {
          ACCESS: {
            KEY: { type: 'string', required: true }
          }
        },
        REGION: { type: 'string', required: true }
      }
    };

    addFlatAliasesToData(data as any, schema);

    // Check that flat aliases are added to the AWS group
    expect(data.AWS.ACCESS_KEY_ID).toBe('test-id');
    expect(data.AWS.SECRET_ACCESS_KEY).toBe('test-secret');
    expect(data.AWS.REGION).toBe('us-east-1'); // This should still exist as the original

    // Also check that nested structure still works
    expect(data.AWS.ACCESS.KEY.ID).toBe('test-id');
  });
});
