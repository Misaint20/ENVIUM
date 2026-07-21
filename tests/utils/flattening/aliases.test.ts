import { describe, it, expect } from 'vitest';
import { flattenObject, createFlatAliases } from '../../../src/utils/flattening/aliases';

describe('flattenObject', () => {
  it('should flatten a simple nested object', () => {
    const obj = { DATABASE: { HOST: 'localhost', PORT: 5432 } };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: 5432,
    });
  });

  it('should handle deeply nested objects', () => {
    const obj = { AWS: { ACCESS: { KEY: { ID: 'abc' } } } };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      AWS_ACCESS_KEY_ID: 'abc',
    });
  });

  it('should handle flat objects (no nesting)', () => {
    const obj = { PORT: 3000, HOST: 'localhost' };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      PORT: 3000,
      HOST: 'localhost',
    });
  });

  it('should handle empty objects', () => {
    const result = flattenObject({});
    expect(result).toEqual({});
  });

  it('should handle objects with array values (not flatten arrays)', () => {
    const obj = { ITEMS: [1, 2, 3], CONFIG: { NAME: 'test' } };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      ITEMS: [1, 2, 3],
      CONFIG_NAME: 'test',
    });
  });

  it('should handle null values inside nested objects', () => {
    const obj = { SERVER: { HOST: null } };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      SERVER_HOST: null,
    });
  });

  it('should handle mixed nested and non-nested values', () => {
    const obj = {
      APP_NAME: 'myapp',
      DATABASE: { HOST: 'localhost', PORT: 5432 },
      DEBUG: true,
    };
    const result = flattenObject(obj as any);

    expect(result).toEqual({
      APP_NAME: 'myapp',
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: 5432,
      DEBUG: true,
    });
  });

  it('should use custom prefix when provided', () => {
    const obj = { HOST: 'localhost', PORT: 5432 };
    const result = flattenObject(obj as any, 'DATABASE');

    expect(result).toEqual({
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: 5432,
    });
  });
});

describe('createFlatAliases', () => {
  it('should create flat aliases for nested data', () => {
    const data = { DATABASE: { HOST: 'localhost', PORT: 5432 } };
    const result = createFlatAliases(data as any);

    expect(result).toEqual({
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: 5432,
    });
  });

  it('should handle deeply nested structures', () => {
    const data = { AWS: { ACCESS: { KEY: { ID: 'secret' } } } };
    const result = createFlatAliases(data as any);

    expect(result).toEqual({
      AWS_ACCESS_KEY_ID: 'secret',
    });
  });

  it('should handle empty data', () => {
    const result = createFlatAliases({});
    expect(result).toEqual({});
  });

  it('should be same as flattenObject', () => {
    const data = { A: { B: { C: 'value' } } };
    expect(createFlatAliases(data as any)).toEqual(flattenObject(data as any));
  });

  it('should handle root-level flat keys', () => {
    const data = { PORT: 3000, HOST: 'localhost' };
    const result = createFlatAliases(data as any);

    expect(result).toEqual({
      PORT: 3000,
      HOST: 'localhost',
    });
  });
});
