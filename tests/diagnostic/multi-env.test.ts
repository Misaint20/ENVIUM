import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import * as os from 'node:os';
import { envium } from '../../src/index';

function makeTempEnvDir(): string {
  return fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-multi-env-'));
}

function writeEnvFile(dir: string, name: string, content: string): void {
  fs.writeFileSync(nodePath.join(dir, name), content, 'utf8');
}

function removeDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

describe('Multi-env file loading', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempEnvDir();
  });

  afterEach(() => {
    if (envium.isInitialized) {
      envium.destroy();
    }
    // Clean up only the env vars that our tests might have written to process.env
    // via Injector.createFlatAliases. This prevents cross-test pollution.
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('MULTI_') || key.startsWith('MYCFG_') || key.startsWith('APP_') || key === 'MULTI_PORT' || key === 'MULTI_HOST' || key === 'MULTI_KEY' || key === 'MULTI_VER' || key === 'MULTI_NEW' || key === 'MULTI_REGION' || key === 'MULTI_ACCESS_KEY' || key === 'MULTI_ENDPOINT' || key === 'MULTI_DB_PORT' || key === 'MULTI_REQUIRED_HOST' || key === 'MULTI_DEBUG') {
        delete process.env[key];
      }
    }
    removeDir(tmpDir);
  });

  describe('auto-detect .env.local (dev mode)', () => {
    it('should merge .env.local on top of base .env in development', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_PORT=3000\nMULTI_HOST=localhost');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_PORT=4000');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MULTI_PORT).toBe(4000);
      expect(envium.MULTI_HOST).toBe('localhost');
    });

    it('should not crash when .env.local does not exist', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_PORT=3000');

      expect(() => envium.init({ path: nodePath.join(tmpDir, '.env') })).not.toThrow();
      expect(envium.MULTI_PORT).toBe(3000);
    });

    it('should preserve groups from base .env when .env.local adds root keys', () => {
      writeEnvFile(tmpDir, '.env', '<MYCFG>\nMULTI_PORT=3000\nMULTI_DEBUG=true\n</MYCFG>\nAPP_NAME=myapp');
      writeEnvFile(tmpDir, '.env.local', 'APP_NAME=myapp-override');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MYCFG.MULTI_PORT).toBe(3000);
      expect(envium.MYCFG.MULTI_DEBUG).toBe(true);
      expect(envium.APP_NAME).toBe('myapp-override');
    });
  });

  describe('auto-detect .env.production (prod mode)', () => {
    it('should merge .env.production on top of base .env in production', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_PORT=3000\nMULTI_HOST=localhost');
      writeEnvFile(tmpDir, '.env.production', 'MULTI_HOST=prod.example.com');

      envium.init({ path: nodePath.join(tmpDir, '.env'), mode: 'production' });

      expect(envium.MULTI_HOST).toBe('prod.example.com');
      expect(envium.MULTI_PORT).toBe(3000);
    });

    it('should not crash when .env.production does not exist', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_PORT=3000');

      expect(() => envium.init({ path: nodePath.join(tmpDir, '.env'), mode: 'production' })).not.toThrow();
      expect(envium.MULTI_PORT).toBe(3000);
    });
  });

  describe('custom envFiles array', () => {
    it('should merge custom env files in order', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base\nMULTI_VER=1');
      writeEnvFile(tmpDir, '.env.override', 'MULTI_KEY=override\nMULTI_NEW=added');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: ['.env.override']
      });

      expect(envium.MULTI_KEY).toBe('override');
      expect(envium.MULTI_VER).toBe(1);
      expect(envium.MULTI_NEW).toBe('added');
    });

    it('should merge multiple custom env files respecting order (last wins)', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base');
      writeEnvFile(tmpDir, '.env.staging', 'MULTI_KEY=staging');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_KEY=local');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: ['.env.staging', '.env.local']
      });

      expect(envium.MULTI_KEY).toBe('local');
    });

    it('should use custom envFiles instead of auto-detect', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_KEY=should-not-load');
      writeEnvFile(tmpDir, '.env.custom', 'MULTI_KEY=custom');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: ['.env.custom']
      });

      expect(envium.MULTI_KEY).toBe('custom');
    });

    it('should accept empty array and skip additional files', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_KEY=should-not-load');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: []
      });

      expect(envium.MULTI_KEY).toBe('base');
    });

    it('should handle absolute paths in envFiles', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base');
      const absOverride = nodePath.join(tmpDir, '.env.absolute');
      writeEnvFile(tmpDir, '.env.absolute', 'MULTI_KEY=absolute');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: [absOverride]
      });

      expect(envium.MULTI_KEY).toBe('absolute');
    });

    it('should warn on malformed env file but not crash', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_KEY=base');
      writeEnvFile(tmpDir, '.env.bad', '\0INVALID=bad');

      expect(() => envium.init({
        path: nodePath.join(tmpDir, '.env'),
        envFiles: ['.env.bad']
      })).not.toThrow();
      expect(envium.MULTI_KEY).toBe('base');
    });
  });

  describe('schema validation with multi-env merge', () => {
    it('should validate merged data against schema', () => {
      // Use flat keys instead of <GROUP> syntax to simplify the unflattenAndMerge flow.
      // Flat keys are more predictable: deepMerge replaces them directly,
      // then unflattenAndMerge maps them to nested paths using the schema.
      writeEnvFile(tmpDir, '.env', 'MYCFG_MULTI_PORT=3000\nMYCFG_MULTI_DEBUG=true');
      writeEnvFile(tmpDir, '.env.local', 'MYCFG_MULTI_PORT=8080');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        schema: {
          MYCFG: {
            MULTI_PORT: { type: 'number', required: true },
            MULTI_DEBUG: { type: 'boolean' }
          }
        }
      });

      expect(envium.MYCFG.MULTI_PORT).toBe(8080);
      expect(envium.MYCFG.MULTI_DEBUG).toBe(true);
    });

    it('should fail validation if merged data is missing required field', () => {
      writeEnvFile(tmpDir, '.env', 'MYCFG_MULTI_PORT=3000');

      expect(() => envium.init({
        path: nodePath.join(tmpDir, '.env'),
        schema: {
          MYCFG: {
            MULTI_PORT: { type: 'number', required: true },
            MULTI_REQUIRED_HOST: { type: 'string', required: true }
          }
        }
      })).toThrow(/Schema validation failed/);
    });

    it('should validate merged <GROUP> data against schema with process.env cleanup', () => {
      // Ensure process.env doesn't have keys that could interfere with unflattenAndMerge
      for (const key of Object.keys(process.env)) {
        if (key.startsWith('MYCFG_') || key.startsWith('MULTI_')) {
          delete process.env[key];
        }
      }

      writeEnvFile(tmpDir, '.env', '<MYCFG>\nMULTI_PORT=3000\nMULTI_DEBUG=true\n</MYCFG>');
      writeEnvFile(tmpDir, '.env.local', '<MYCFG>\nMULTI_PORT=8080\n</MYCFG>');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        schema: {
          MYCFG: {
            MULTI_PORT: { type: 'number', required: true },
            MULTI_DEBUG: { type: 'boolean' }
          }
        }
      });

      expect(envium.MYCFG.MULTI_PORT).toBe(8080);
      expect(envium.MYCFG.MULTI_DEBUG).toBe(true);
    });
  });

  describe('group merge behavior', () => {
    it('should merge groups from additional env files', () => {
      writeEnvFile(tmpDir, '.env', '<MYCFG>\nMULTI_PORT=3000\n</MYCFG>');
      writeEnvFile(tmpDir, '.env.local', '<DATABASE>\nMULTI_HOST=db.local\nMULTI_DB_PORT=5432\n</DATABASE>');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MYCFG.MULTI_PORT).toBe(3000);
      expect(envium.DATABASE.MULTI_HOST).toBe('db.local');
      expect(envium.DATABASE.MULTI_DB_PORT).toBe(5432);
    });

    it('should deep-merge nested values within groups', () => {
      writeEnvFile(tmpDir, '.env', '<MYCFG>\nMULTI_REGION=us-east-1\nMULTI_ACCESS_KEY=base-key\n</MYCFG>');
      writeEnvFile(tmpDir, '.env.local', '<MYCFG>\nMULTI_ACCESS_KEY=override-key\n</MYCFG>');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MYCFG.MULTI_REGION).toBe('us-east-1');
      expect(envium.MYCFG.MULTI_ACCESS_KEY).toBe('override-key');
    });

    it('should deep-merge nested values within groups (2 levels)', () => {
      writeEnvFile(tmpDir, '.env', '<MYCFG>\nMULTI_REGION=us-east-1\nMULTI_ENDPOINT=https://original.amazonaws.com\n</MYCFG>');
      writeEnvFile(tmpDir, '.env.local', '<MYCFG>\nMULTI_ENDPOINT=https://override.amazonaws.com\nMULTI_REGION=eu-west-1\n</MYCFG>');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MYCFG.MULTI_REGION).toBe('eu-west-1');
      expect(envium.MYCFG.MULTI_ENDPOINT).toBe('https://override.amazonaws.com');
    });
  });

  describe('edge cases', () => {
    it('should handle .env with no content and envFiles', () => {
      writeEnvFile(tmpDir, '.env', '');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_PORT=3000');

      envium.init({ path: nodePath.join(tmpDir, '.env') });

      expect(envium.MULTI_PORT).toBe(3000);
    });

    it('should handle .env that does not exist at all', () => {
      writeEnvFile(tmpDir, '.env.local', 'MULTI_PORT=3000');

      expect(() => envium.init({
        path: nodePath.join(tmpDir, '.env')
      })).not.toThrow();
    });

    it('should support autoGroup with multi-env merged data', () => {
      writeEnvFile(tmpDir, '.env', 'MULTI_REGION=us-east-1\nMULTI_ACCESS_KEY=test\nAPP_NAME=myapp');
      writeEnvFile(tmpDir, '.env.local', 'MULTI_REGION=us-west-2');

      envium.init({
        path: nodePath.join(tmpDir, '.env'),
        autoGroup: true
      });

      expect(envium.MULTI_REGION).toBe('us-west-2');
      expect(envium.MULTI_ACCESS_KEY).toBe('test');
      expect(envium.APP_NAME).toBe('myapp');
    });
  });
});
