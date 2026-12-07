import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { Parser } from '../../src/core/Parser.js';
import { Caster } from '../../src/core/Caster.js';
import { createEnvium } from '../../src/runtime/createEnvium.js';
import { silentLogger } from '../../src/logger.js';
import { defineSchema } from '../../src/types/index.js';
import { EnviumError } from '../../src/errors.js';
import type { SchemaNode } from '../../src/types/index.js';

const temporaryDirectories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-hardening-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('Caster safety', () => {
  it('keeps huge numbers as strings instead of returning Infinity', () => {
    const huge = '9'.repeat(400);
    expect(Caster.cast(huge)).toBe(huge);
  });

  it('preserves leading zeros and identifiers beyond 2^53', () => {
    expect(Caster.cast('007')).toBe('007');
    expect(Caster.cast('12345678901234567890')).toBe('12345678901234567890');
    expect(Caster.cast('0000')).toBe('0000');
  });

  it('still casts ordinary numbers and booleans', () => {
    expect(Caster.cast('3000')).toBe(3000);
    expect(Caster.cast('-0.5')).toBe(-0.5);
    expect(Caster.cast('TRUE')).toBe(true);
  });
});

describe('Parser hardening', () => {
  it('rejects prototype-polluting group and key names', () => {
    expect(() => Parser.parse('<__proto__>\nX=1')).toThrow(EnviumError);
    expect(() => Parser.parse('__proto__=polluted')).toThrow(/Unsafe/);
    expect(() => Parser.parse('<constructor>\nX=1')).toThrow(/Unsafe/);
    expect(({} as Record<string, unknown>).X).toBeUndefined();
  });

  it('keeps quoted values as strings and supports comments and export', () => {
    const result = Parser.parse('export PORT="3000"\nDEBUG=true # inline comment\nURL=https://x.dev/#frag');
    expect(result.data.PORT).toBe('3000');
    expect(result.data.DEBUG).toBe(true);
    expect(result.data.URL).toBe('https://x.dev/#frag');
  });

  it('normalizes BOM and CRLF and validates flags', () => {
    const result = Parser.parse('\uFEFFA=1\r\nB=2\r\n');
    expect(result.data).toEqual({ A: 1, B: 2 });
  });

  it('reports unbalanced quotes, invalid lines and control characters', () => {
    expect(() => Parser.parse('PORT="3000')).toThrow(/Unbalanced/);
    expect(() => Parser.parse('not an assignment')).toThrow(/Expected/);
    expect(() => Parser.parse('A=\u0000')).toThrow(/Control/);
  });

  it('honors duplicate policies', () => {
    expect(() => Parser.parse('A=1\nA=2', { onDuplicate: 'error' })).toThrow(/Duplicate/);
    expect(Parser.parse('A=1\nA=2', { onDuplicate: 'last' }).data.A).toBe(2);
  });

  it('enforces file, line and variable limits', () => {
    expect(() => Parser.parse('A=1\nB=2', { limits: { maxVars: 1 } })).toThrow(/Too many/);
    expect(() => Parser.parse('A=1', { limits: { maxFileBytes: 2 } })).toThrow(/maximum size/);
    expect(() => Parser.parse(`A=${'x'.repeat(20)}`, { limits: { maxLineLength: 10 } })).toThrow(/maximum length/);
  });
});

describe('Production immutability and secret handling', () => {
  it('rejects writes at every level and redacts sensitive values', () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    fs.writeFileSync(envPath, '<SERVER>\nPORT=3000\n</SERVER>\n<AUTH>\nTOKEN=abc123\n</AUTH>\n');

    const schema = defineSchema({
      SERVER: { PORT: { type: 'number', required: true } },
      AUTH: { TOKEN: { type: 'string', required: true } },
    });

    const env = createEnvium({ path: envPath, schema, mode: 'production', processEnv: 'none', logger: silentLogger });

    expect(env.SERVER.PORT).toBe(3000);
    expect(() => {
      (env.SERVER as { PORT: number }).PORT = 4000;
    }).toThrow(/read-only/);
    expect(() => {
      (env as unknown as { SERVER: unknown }).SERVER = {};
    }).toThrow(/read-only/);

    const inspect = (env as unknown as Record<symbol, () => Record<string, unknown>>)[
      Symbol.for('nodejs.util.inspect.custom')
    ];
    expect(inspect?.()).toEqual({
      SERVER: { PORT: 3000 },
      AUTH: { TOKEN: '***' },
    });

    expect(JSON.stringify(env)).not.toContain('abc123');
    expect(env.reveal('AUTH.TOKEN')).toBe('abc123');

    env.destroy();
  });

  it('does not touch process.env by default and can opt into writing', () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    const silentKey = 'ENVIUM_TEST_SILENT_KEY';
    const writeKey = 'ENVIUM_TEST_WRITE_KEY';

    fs.writeFileSync(envPath, `${silentKey}=hidden\n${writeKey}=visible\n`);

    const silentEnv = createEnvium({ path: envPath, processEnv: 'none', logger: silentLogger });
    expect(process.env[silentKey]).toBeUndefined();
    silentEnv.destroy();

    const writingEnv = createEnvium({ path: envPath, processEnv: 'write', logger: silentLogger });
    expect(process.env[writeKey]).toBe('visible');
    writingEnv.destroy();

    delete process.env[silentKey];
    delete process.env[writeKey];
  });

  it('rejects dangerous schema keys', () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    fs.writeFileSync(envPath, 'A=1');

    const schema = JSON.parse('{"__proto__":{"type":"string"}}') as SchemaNode;

    expect(() =>
      createEnvium({ path: envPath, schema, logger: silentLogger })
    ).toThrow(/Unsafe|Schema validation failed/);
  });
});
