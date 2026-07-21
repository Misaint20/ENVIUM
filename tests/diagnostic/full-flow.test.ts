import { describe, it, expect } from 'vitest';
import { Parser } from '../../src/core/Parser';
import { Injector } from '../../src/core/Injector';
import { mergeFlattAndGrouped } from '../../src/utils/flattening/merge';
import { addFlatAliasesToData } from '../../src/utils/flattening/schema';

describe('Full Flow: unflattenAndMerge + proxy access', () => {

  // ─── Scenario 1: Flat .env with schema ───────────────────────
  describe('Flat .env → grouped access', () => {
    it('should resolve flat SERVER_PORT as envium.SERVER.PORT', () => {
      const parsed = { SERVER_PORT: '3000', NODE_ENV: 'development' };
      const schema = { SERVER: { PORT: { type: 'number' } }, NODE_ENV: { type: 'string' } };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.SERVER).toBeDefined();
      expect(result.SERVER.PORT).toBe(3000);
      expect((result as any).SERVER_PORT).toBeUndefined(); // flat key consumed
    });

    it('should NOT split ACCESS_KEY_ID inside a group', () => {
      // Simulating what Parser produces with <AWS> ACCESS_KEY_ID=abc
      const parsed = { AWS: { ACCESS_KEY_ID: 'abc' } };
      const schema = { AWS: { ACCESS_KEY_ID: { type: 'string' } } };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.AWS).toBeDefined();
      expect(result.AWS.ACCESS_KEY_ID).toBe('abc'); // key kept as-is
    });

    it('should resolve flat keys at root level', () => {
      const parsed = { NODE_ENV: 'development', PORT: '8080' };
      const schema = { NODE_ENV: { type: 'string' }, PORT: { type: 'number' } };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.NODE_ENV).toBe('development');
      expect(result.PORT).toBe(8080);
    });
  });

  // ─── Scenario 2: Grouped .env with schema ────────────────────
  describe('Grouped .env → grouped access', () => {
    it('should preserve grouped structure from <SERVER> PORT=3000', () => {
      const parsed = { SERVER: { PORT: 3000, DEBUG: true } };
      const schema = { SERVER: { PORT: { type: 'number' }, DEBUG: { type: 'boolean' } } };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.SERVER.PORT).toBe(3000);
      expect(result.SERVER.DEBUG).toBe(true);
    });

    it('should add flat aliases for destructuring support', () => {
      const data: any = {
        AWS: {
          ACCESS: { KEY: { ID: 'test-id' } },
          REGION: 'us-east-1'
        }
      };
      const schema: any = {
        AWS: {
          ACCESS: { KEY: { ID: { type: 'string' } } },
          REGION: { type: 'string' }
        }
      };

      addFlatAliasesToData(data, schema);

      // Flat alias added
      expect(data.AWS.ACCESS_KEY_ID).toBe('test-id');
      // Nested still works
      expect(data.AWS.ACCESS.KEY.ID).toBe('test-id');
      // Root-level key unchanged
      expect(data.AWS.REGION).toBe('us-east-1');
    });
  });

  // ─── Scenario 3: Mixed .env (flat + grouped) ────────────────
  describe('Mixed .env (flat + grouped)', () => {
    it('should merge flat ROOT_KEY with grouped <SERVER> PORT', () => {
      const parsed = {
        NODE_ENV: 'development',
        SERVER: { PORT: 3000 }
      };
      const schema = {
        NODE_ENV: { type: 'string' },
        SERVER: { PORT: { type: 'number' } }
      };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.NODE_ENV).toBe('development');
      expect(result.SERVER.PORT).toBe(3000);
    });

    it('should give priority to grouped value over flat key with same path', () => {
      // User has both SERVER_PORT=3000 (flat) and <SERVER> PORT=8080 (grouped)
      const parsed = {
        SERVER_PORT: '3000',
        SERVER: { PORT: 8080 }
      };
      const schema = { SERVER: { PORT: { type: 'number' } } };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      // The grouped <SERVER> PORT=8080 should win because it's more explicit
      expect(result.SERVER.PORT).toBe(8080);
    });
  });

  // ─── Scenario 4: process.env override behavior ───────────────
  describe('process.env override behavior', () => {
    it('should let process.env override parsed .env on exact path match', () => {
      const parsed = { SERVER: { PORT: 3000 } };
      const schema = { SERVER: { PORT: { type: 'number' } } };
      const processEnv = { SERVER_PORT: '8080' };

      const result = Injector.unflattenAndMerge(parsed, schema, processEnv);

      // process.env overrides CI/CD style
      expect(result.SERVER.PORT).toBe(8080);
    });

    it('should NOT let unrelated process.env leak into grouped data', () => {
      const parsed = { SERVER: { PORT: 3000 } };
      const schema = { SERVER: { PORT: { type: 'number' } } };
      const processEnv = { PATH: '/usr/bin', HOME: '/root', SERVER_PORT: '8080' };

      const result = Injector.unflattenAndMerge(parsed, schema, processEnv);

      // Only SERVER_PORT should map; PATH and HOME should NOT appear
      expect(result.SERVER.PORT).toBe(8080);
      expect((result as any).PATH).toBeUndefined();
      expect((result as any).HOME).toBeUndefined();
    });
  });

  // ─── Scenario 5: Deeply nested flat aliases ──────────────────
  describe('Deeply nested flat aliases', () => {
    it('should support 3-level deep aliases like ACCESS.KEY.ID → ACCESS_KEY_ID', () => {
      const data: any = {
        AWS: {
          ACCESS: { KEY: { ID: 'secret', SECRET: 'key' } },
          REGION: 'us-west-2'
        }
      };
      const schema: any = {
        AWS: {
          ACCESS: { KEY: { ID: { type: 'string' }, SECRET: { type: 'string' } } },
          REGION: { type: 'string' }
        }
      };

      addFlatAliasesToData(data, schema);

      expect(data.AWS.ACCESS_KEY_ID).toBe('secret');
      expect(data.AWS.ACCESS_KEY_SECRET).toBe('key');
      expect(data.AWS.REGION).toBe('us-west-2');
    });
  });

  // ─── Scenario 6: UnflattenAndMerge preserves existing groups ─
  describe('UnflattenAndMerge with pre-grouped data', () => {
    it('should keep existing group values when merging new flat keys', () => {
      const parsed = {
        DATABASE: { HOST: 'localhost', PORT: 5432 }
      };
      const schema = {
        DATABASE: { HOST: { type: 'string' }, PORT: { type: 'number' } }
      };
      const processEnv = { DATABASE_HOST: 'production.db.com' };

      const result = Injector.unflattenAndMerge(parsed, schema, processEnv);

      // process.env DATABASE_HOST overrides
      expect(result.DATABASE.HOST).toBe('production.db.com');
      // Original DATABASE.PORT preserved
      expect(result.DATABASE.PORT).toBe(5432);
    });

    it('should handle flat key with underscore that maps to existing group', () => {
      const parsed = {
        DATABASE_HOST: 'localhost',
        DATABASE: { PORT: 5432 }
      };
      const schema = {
        DATABASE: { HOST: { type: 'string' }, PORT: { type: 'number' } }
      };

      const result = Injector.unflattenAndMerge(parsed, schema, {});

      expect(result.DATABASE.HOST).toBe('localhost');
      expect(result.DATABASE.PORT).toBe(5432);
      expect((result as any).DATABASE_HOST).toBeUndefined(); // flat key consumed
    });
  });

  // ─── Scenario 7: No schema mode ─────────────────────────────
  describe('Without schema (no schema merge)', () => {
    it('should infer nested structure from underscore keys', () => {
      const parsed = { DATABASE_HOST: 'localhost', DATABASE_PORT: '5432' };

      const result = mergeFlattAndGrouped(
        parsed,
        {},
        undefined
      );

      expect(result.DATABASE).toBeDefined();
      expect(result.DATABASE.HOST).toBe('localhost');
      expect(result.DATABASE.PORT).toBe(5432); // Caster converts '5432' → 5432
    });
  });

  // ─── Scenario 8: Full Parser → unflattenAndMerge flow ──────
  describe('Full Parser → unflattenAndMerge flow', () => {
    it('should handle mixed <GROUP> and flat keys end-to-end', () => {
      const envContent = `
        NODE_ENV=development
        <SERVER>
        PORT=3000
        DEBUG=true
        </SERVER>
      `;

      const parseResult = Parser.parse(envContent);
      const schema = {
        NODE_ENV: { type: 'string' },
        SERVER: { PORT: { type: 'number' }, DEBUG: { type: 'boolean' } }
      };

      const result = Injector.unflattenAndMerge(
        parseResult.data,
        schema,
        {}
      );

      expect(result.NODE_ENV).toBe('development');
      expect(result.SERVER.PORT).toBe(3000);
      expect(result.SERVER.DEBUG).toBe(true);
    });

    it('should handle XML closing tags correctly end-to-end', () => {
      const envContent = `
        <DATABASE>
        HOST=localhost
        PORT=5432
        </DATABASE>
        APP_NAME=myapp
      `;

      const parseResult = Parser.parse(envContent);
      const schema = {
        APP_NAME: { type: 'string' },
        DATABASE: { HOST: { type: 'string' }, PORT: { type: 'number' } }
      };

      const result = Injector.unflattenAndMerge(
        parseResult.data,
        schema,
        {}
      );

      expect(result.APP_NAME).toBe('myapp');
      expect(result.DATABASE.HOST).toBe('localhost');
      expect(result.DATABASE.PORT).toBe(5432);
    });

    it('should handle flat env vars from cloud CI/CD merged with local grouped .env', () => {
      // Local .env
      const envContent = `
        <DATABASE>
        HOST=localhost
        PORT=5432
        </DATABASE>
      `;

      // CI/CD system env vars
      const systemEnv = {
        DATABASE_HOST: 'production.example.com',
        DATABASE_PORT: '5432',
        NODE_ENV: 'production'
      };

      const parseResult = Parser.parse(envContent);
      const schema = {
        DATABASE: {
          HOST: { type: 'string', required: true },
          PORT: { type: 'number', required: true }
        }
      };

      const result = Injector.unflattenAndMerge(
        parseResult.data,
        schema,
        systemEnv
      );

      // CI/CD values should win over local .env
      expect(result.DATABASE.HOST).toBe('production.example.com');
      expect(result.DATABASE.PORT).toBe(5432);
      // NODE_ENV is not in schema so should NOT be injected
      expect((result as any).NODE_ENV).toBeUndefined();
    });
  });
});
