import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { createEnvium } from '../../src/runtime/createEnvium.js';
import { silentLogger } from '../../src/logger.js';
import { defineSchema } from '../../src/types/index.js';
import type { EnvChanges } from '../../src/types/index.js';

const temporaryDirectories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-runtime-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

const schema = defineSchema({
  SERVER: {
    PORT: { type: 'number', required: true },
    DEBUG: { type: 'boolean' },
  },
  APP_NAME: { type: 'string', required: true },
});

describe('createEnvium', () => {
  it('creates isolated instances with typed values and defaults', () => {
    const firstDir = tempDir();
    const secondDir = tempDir();
    fs.writeFileSync(nodePath.join(firstDir, '.env'), '<SERVER>\nPORT=3000\n</SERVER>\nAPP_NAME=one\n');
    fs.writeFileSync(nodePath.join(secondDir, '.env'), '<SERVER>\nPORT=4000\n</SERVER>\nAPP_NAME=two\n');

    const first = createEnvium({ path: nodePath.join(firstDir, '.env'), schema, watch: false, logger: silentLogger });
    const second = createEnvium({ path: nodePath.join(secondDir, '.env'), schema, watch: false, logger: silentLogger });

    expect(first.SERVER.PORT).toBe(3000);
    expect(second.SERVER.PORT).toBe(4000);
    expect(first.SERVER.DEBUG).toBeUndefined();
    expect(first.APP_NAME).toBe('one');

    first.destroy();
    second.destroy();
  });

  it('emits one change event per real modification', async () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    fs.writeFileSync(envPath, 'SERVER_PORT=3000\nAPP_NAME=app\n');

    const env = createEnvium({
      path: envPath,
      schema,
      watch: true,
      logger: silentLogger,
    });

    expect(env.SERVER.PORT).toBe(3000);

    const event = new Promise<EnvChanges<typeof schema>>((resolve) => {
      env.on('change', resolve);
    });

    // Give the directory watcher a tick to register before writing.
    await new Promise((resolve) => setTimeout(resolve, 100));
    fs.writeFileSync(envPath, 'SERVER_PORT=4000\nAPP_NAME=app\n');

    const result = await Promise.race([
      event,
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('reload timeout')), 8000)),
    ]);

    expect(result.keys).toContain('SERVER');
    expect(env.SERVER.PORT).toBe(4000);

    env.destroy();
  }, 20000);

  it('keeps the previous data when a reload breaks the schema', async () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    fs.writeFileSync(envPath, 'SERVER_PORT=3000\nAPP_NAME=app\n');

    const env = createEnvium({ path: envPath, schema, watch: true, logger: silentLogger });
    expect(env.SERVER.PORT).toBe(3000);

    fs.writeFileSync(envPath, 'SERVER_PORT=not-a-number\nAPP_NAME=app\n');
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(env.SERVER.PORT).toBe(3000);
    env.destroy();
  });

  it('can use a readonly config without runtime mutation', () => {
    const directory = tempDir();
    fs.writeFileSync(nodePath.join(directory, '.env'), 'SERVER_PORT=3000\nAPP_NAME=app\n');

    const env = createEnvium({
      path: nodePath.join(directory, '.env'),
      schema,
      readonly: true,
      watch: false,
      logger: silentLogger,
      mode: 'production',
    });

    expect(env.activeMode).toBe('production');
    expect(env.isInitialized).toBe(true);
    env.destroy();
  });
});
