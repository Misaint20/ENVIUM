import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { createEnvium } from '../../src/runtime/createEnvium.js';
import { silentLogger } from '../../src/logger.js';
import { EnviumError, EnviumValidationError } from '../../src/errors.js';
import { defineSchema } from '../../src/types/index.js';
import type { EnvChanges } from '../../src/types/index.js';

const directories: string[] = [];

function setup(content: string): { directory: string; envPath: string } {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-api-'));
  directories.push(directory);
  const envPath = nodePath.join(directory, '.env');
  fs.writeFileSync(envPath, content);
  return { directory, envPath };
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

const schema = defineSchema({
  PORT: { type: 'number', required: true },
  DB: {
    HOST: { type: 'string', required: true },
    PASSWORD: { type: 'string', required: true },
  },
});

describe('public API proxy', () => {
  it('reports state, exposes itself and throws before initialization', () => {
    const env = createEnvium<typeof schema>();

    expect(env.isInitialized).toBe(false);
    expect(env.activeMode).toBe('development');
    expect(env.env).toBe(env);
    expect(() => (env as unknown as Record<string, unknown>).PORT).toThrow(/Not initialized/);
    expect(() => {
      (env as unknown as Record<string, unknown>).PORT = 1;
    }).toThrow(/Not initialized/);
    expect(() => {
      (env as unknown as Record<string, unknown>).isInitialized = true;
    }).toThrow(/read-only/);
    expect(String(env)).toBe('[Envium: Uninitialized]');
    expect(Number(env)).toBeNaN();
    expect(
      (env as unknown as Record<symbol, () => unknown>)[Symbol.for('nodejs.util.inspect.custom')]?.()
    ).toEqual({});
    expect(env.reveal('PORT')).toBeUndefined();
    expect(env.destroy()).toBeUndefined();
  });

  it('exposes data, methods, descriptors and redacted JSON after init', () => {
    const { envPath } = setup('PORT=3000\n<DB>\nHOST=localhost\nPASSWORD=s3cr3t\n</DB>\n');
    const env = createEnvium({ path: envPath, schema, watch: false, logger: silentLogger, processEnv: 'none' });

    expect(env.isInitialized).toBe(true);
    expect(env.PORT).toBe(3000);
    expect(env.DB.HOST).toBe('localhost');
    expect('PORT' in env).toBe(true);
    expect('NOPE' in env).toBe(false);
    expect(Object.keys(env).sort()).toEqual(['DB', 'PORT']);

    const descriptor = Object.getOwnPropertyDescriptor(env, 'PORT');
    expect(descriptor?.enumerable).toBe(true);
    expect(descriptor?.value).toBe(3000);
    expect(Object.getOwnPropertyDescriptor(env, 'init')?.enumerable).toBe(false);

    expect(JSON.parse(JSON.stringify(env))).toEqual({
      PORT: 3000,
      DB: { HOST: 'localhost', PASSWORD: '***' },
    });

    expect(env.reveal('PORT')).toBe(3000);
    expect(env.reveal('DB.PASSWORD')).toBe('s3cr3t');
    expect(env.reveal('DB.MISSING')).toBeUndefined();

    const clone = env.reveal('DB') as { HOST: string };
    clone.HOST = 'mutated';
    expect(env.DB.HOST).toBe('localhost');

    env.destroy();
    expect(env.isInitialized).toBe(false);
    expect(env.activeMode).toBe('development');
  });

  it('emits custom events, filters onChange and supports off', () => {
    const { envPath } = setup('PORT=3000\n<DB>\nHOST=localhost\nPASSWORD=s3cr3t\n</DB>\n');
    const env = createEnvium({ path: envPath, schema, watch: false, logger: silentLogger, processEnv: 'none' });

    const custom: unknown[] = [];
    const listener = (...args: unknown[]) => custom.push(...args);
    env.on('custom', listener);
    expect(env.emit('custom', 1, 2)).toBe(true);
    expect(custom).toEqual([1, 2]);

    env.off('custom', listener);
    expect(env.emit('custom', 3)).toBe(false);

    const portChanges: EnvChanges<typeof schema>[] = [];
    env.onChange('PORT', (event) => portChanges.push(event));
    env.emit('change', { keys: ['DB'], changes: {}, data: {} } satisfies EnvChanges);
    env.emit('change', { keys: ['PORT'], changes: {}, data: {} } satisfies EnvChanges);
    expect(portChanges).toHaveLength(1);

    env.off('change');
    expect(env.emit('change', { keys: ['PORT'], changes: {}, data: {} })).toBe(false);

    env.on('change', () => undefined);
    expect(env.emit('change', { keys: [], changes: {}, data: {} })).toBe(true);
    env.off('change', () => undefined);

    env.destroy();
  });

  it('warns on double init and can initialize again after destroy', () => {
    const { envPath } = setup('PORT=3000\n<DB>\nHOST=localhost\nPASSWORD=s3cr3t\n</DB>\n');
    const warnings: string[] = [];
    const env = createEnvium({
      path: envPath,
      schema,
      watch: false,
      logger: { warn: (message: unknown) => warnings.push(String(message)) },
      processEnv: 'none',
    });

    env.init({ path: envPath, schema, watch: false, processEnv: 'none' });
    expect(warnings.join('\n')).toContain('Already initialized');
    expect(env.PORT).toBe(3000);

    env.destroy();
    env.init({ path: envPath, schema, watch: false, processEnv: 'none' });
    expect(env.PORT).toBe(3000);
    env.destroy();
  });

  it('reads process.env overrides only in read mode and writes only in write mode', () => {
    const { envPath } = setup('ENVIUM_READ_KEY=from-file\n<ENVIUM_GROUP>\nHOST=file-host\n</ENVIUM_GROUP>\n');
    const readSchema = defineSchema({
      ENVIUM_READ_KEY: { type: 'string', required: true },
      ENVIUM_GROUP: { HOST: { type: 'string', required: true } },
    });

    process.env.ENVIUM_READ_KEY = 'from-env';
    process.env.ENVIUM_GROUP_HOST = 'env-host';

    const readEnv = createEnvium({
      path: envPath,
      schema: readSchema,
      processEnv: 'read',
      watch: false,
      logger: silentLogger,
    });
    expect(readEnv.ENVIUM_READ_KEY).toBe('from-env');
    expect(readEnv.ENVIUM_GROUP.HOST).toBe('env-host');
    expect(process.env.ENVIUM_GROUP_HOST).toBe('env-host');
    readEnv.destroy();

    delete process.env.ENVIUM_READ_KEY;
    delete process.env.ENVIUM_GROUP_HOST;

    const writeEnv = createEnvium({
      path: envPath,
      schema: readSchema,
      processEnv: 'write',
      watch: false,
      logger: silentLogger,
    });
    expect(process.env.ENVIUM_READ_KEY).toBe('from-file');
    expect(process.env.ENVIUM_GROUP_HOST).toBe('file-host');
    writeEnv.destroy();

    delete process.env.ENVIUM_READ_KEY;
    delete process.env.ENVIUM_GROUP_HOST;
  });

  it('injects flat process.env keys in production without adding aliases', () => {
    const { envPath } = setup('<ENVIUM_PROD>\nHOST=prod-host\n</ENVIUM_PROD>\n');
    const prodSchema = defineSchema({ ENVIUM_PROD: { HOST: { type: 'string', required: true } } });
    delete process.env.ENVIUM_PROD_HOST;

    const env = createEnvium({
      path: envPath,
      schema: prodSchema,
      mode: 'production',
      processEnv: 'write',
      watch: false,
      logger: silentLogger,
    });

    expect(env.ENVIUM_PROD.HOST).toBe('prod-host');
    expect(process.env.ENVIUM_PROD_HOST).toBe('prod-host');
    expect(process.env.ENVIUM_PROD).toBeUndefined();
    env.destroy();
    delete process.env.ENVIUM_PROD_HOST;
  });

  it('rejects invalid modes and reports coded validation errors', () => {
    const { envPath } = setup('PORT=not-a-number\n<DB>\nHOST=localhost\nPASSWORD=x\n</DB>\n');

    expect(() =>
      createEnvium({
        path: envPath,
        schema,
        mode: 'staging' as never,
        watch: false,
        logger: silentLogger,
      })
    ).toThrow(EnviumError);

    try {
      createEnvium({ path: envPath, schema, watch: false, logger: silentLogger });
      expect.unreachable('expected validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(EnviumValidationError);
      expect((error as EnviumError).code).toBe('ENVIUM_VALIDATION_TYPE');
      expect((error as Error).message).not.toContain('not-a-number');
    }
  });
});
