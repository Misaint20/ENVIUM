import { describe, it, expect, vi, afterEach } from 'vitest';
import { Parser } from '../../src/core/Parser.js';
import { NativeValidator } from '../../src/validation/NativeValidator.js';
import {
  findNestedPath,
  getNestedValue,
  inferNestedPath,
  setNestedValue,
} from '../../src/utils/flattening/path.js';
import { buildSchemaIndex } from '../../src/utils/flattening/schema.js';
import { EnviumConfigError, EnviumError, EnviumValidationError } from '../../src/errors.js';
import type { EnvData, SchemaNode } from '../../src/types/index.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Parser remaining branches', () => {
  it('tracks mixed styles, inline groups and closing tags', () => {
    const mixed = Parser.parse('PORT=3000\n<DB>\nHOST=localhost\n</DB>\nNAME=app');
    expect(mixed.metadata.style).toBe('mixed');
    expect(mixed.metadata.groups).toEqual(['DB']);

    const inline = Parser.parse('<AWS> REGION=us-east-1\n[AWS] ZONE=a');
    expect((inline.data.AWS as Record<string, unknown>).ZONE).toBe('a');
    expect((inline.data.AWS as Record<string, unknown>).REGION).toBe('us-east-1');

    const reset = Parser.parse('<A>\nX=1\n</A>\nY=2');
    expect(reset.data.Y).toBe(2);
    expect((reset.data.A as Record<string, unknown>).X).toBe(1);
  });

  it('warns on duplicates and can replace a scalar with a group', () => {
    const warnings: string[] = [];
    const result = Parser.parse('A=1\nA=2', {
      logger: { warn: (message: unknown) => warnings.push(String(message)) },
    });
    expect(result.data.A).toBe(2);
    expect(warnings.join('\n')).toContain('Duplicate key');

    const replaced = Parser.parse('SERVER=production\n<SERVER>\nPORT=3000\n</SERVER>', {
      onDuplicate: 'last',
    });
    expect(replaced.data.SERVER).toEqual({ PORT: 3000 });
  });

  it('enforces key length and validates closing group names', () => {
    expect(() => Parser.parse('LONG=1', { limits: { maxKeyLength: 3 } })).toThrow(/maximum length/);
    expect(() => Parser.parse('<A>\nX=1\n</__proto__>')).toThrow(/Unsafe/);
    expect(() => Parser.parse('<__proto__>\nX=1')).toThrow(/Unsafe/);
    expect(() => Parser.parse('<bad name>\nX=1')).toThrow(EnviumError);
  });

  it('unescapes quoted values and ignores comments inside quotes', () => {
    const result = Parser.parse(`A='it\\'s'\nB="line\\nnext"\nC="value # kept"\nD=1 # removed`);
    expect(result.data.A).toBe("it's");
    expect(result.data.B).toBe('line\nnext');
    expect(result.data.C).toBe('value # kept');
    expect(result.data.D).toBe(1);
  });

  it('returns empty data for empty or commented content', () => {
    expect(Parser.parse('')).toEqual({ data: {}, metadata: { style: 'flat', groups: [] } });
    expect(Parser.parse('# only comments\n\n').data).toEqual({});
  });
});

describe('NativeValidator remaining branches', () => {
  it('rejects group scalars, unsafe keys, bad defaults and depth', () => {
    expect(() =>
      NativeValidator.validate({ DB: 'scalar' } as never, { DB: { HOST: { type: 'string' } } })
    ).toThrow(/Expected group/);

    const unsafeSchema = JSON.parse('{"__proto__":{"type":"string"}}') as SchemaNode;
    expect(() => NativeValidator.validate({}, unsafeSchema)).toThrow(EnviumConfigError);

    expect(() =>
      NativeValidator.validate({}, { PORT: { type: 'number', default: 'nope' as never } })
    ).toThrow(/Default for/);

    let deep: SchemaNode = { LEAF: { type: 'string' } };
    for (let index = 0; index < 70; index += 1) deep = { NESTED: deep };
    expect(() => NativeValidator.validate({}, deep)).toThrow(EnviumValidationError);
  });

  it('creates missing optional groups and reports coded missing fields', () => {
    const data: EnvData = {};
    NativeValidator.validate(data, { DB: { HOST: { type: 'string' } } });
    expect(data.DB).toEqual({});

    try {
      NativeValidator.validate({}, { DB: { HOST: { type: 'string', required: true } } });
      expect.unreachable();
    } catch (error) {
      expect((error as EnviumError).code).toBe('ENVIUM_VALIDATION_MISSING');
      expect((error as EnviumError).path).toBe('DB.HOST');
    }
  });
});

describe('path helpers remaining branches', () => {
  it('infers safe nested paths only', () => {
    expect(inferNestedPath('DATABASE_HOST')).toEqual(['DATABASE', 'HOST']);
    expect(inferNestedPath('PORT')).toEqual(['PORT']);
    expect(inferNestedPath('_LEADING')).toEqual(['_LEADING']);
    expect(inferNestedPath('A__B')).toEqual(['A__B']);
    expect(inferNestedPath('A___proto__')).toEqual(['A___proto__']);
  });

  it('creates nested values and rejects unsafe segments', () => {
    const data: EnvData = {};
    setNestedValue(data, ['A', 'B'], 1);
    expect(data).toEqual({ A: { B: 1 } });
    setNestedValue(data, ['A', 'C'], 2);
    expect(getNestedValue(data, ['A', 'C'])).toBe(2);
    expect(getNestedValue(data, ['A', 'MISSING'])).toBeUndefined();
    expect(getNestedValue(data, ['__proto__'])).toBeUndefined();
    expect(() => setNestedValue(data, ['__proto__'], 1)).toThrow(EnviumError);
    expect(() => setNestedValue(data, ['A', '__proto__'], 1)).toThrow(EnviumError);
  });

  it('detects circular and overly deep schemas', () => {
    const circular: SchemaNode = { A: {} };
    (circular.A as SchemaNode).SELF = circular;
    expect(() => findNestedPath('X', circular)).toThrow(/circular/i);

    let deep: SchemaNode = { LEAF: { type: 'string' } };
    for (let index = 0; index < 70; index += 1) deep = { NESTED: deep };
    expect(() => findNestedPath('X', deep)).toThrow(EnviumError);
  });

  it('warns and skips ambiguous leaf fallbacks', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const schema: SchemaNode = {
      A: { VALUE: { type: 'string' } },
      B: { VALUE: { type: 'string' } },
    };

    expect(findNestedPath('VALUE', schema)).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('builds the flat schema index once', () => {
    const index = buildSchemaIndex({
      SERVER: { PORT: { type: 'number' } },
      AWS: { ACCESS: { KEY: { ID: { type: 'string' } } } },
    });

    expect(index.get('SERVER_PORT')).toEqual(['SERVER', 'PORT']);
    expect(index.get('AWS_ACCESS_KEY_ID')).toEqual(['AWS', 'ACCESS', 'KEY', 'ID']);
  });
});
