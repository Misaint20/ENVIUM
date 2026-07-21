import { describe, it, expect } from 'vitest';
import { unflattenFromSchema, addFlatAliasesToData } from '../../../src/utils/flattening/schema';

describe('unflattenFromSchema', () => {
  it('should map flat keys into nested structure from schema', () => {
    const flatData = { SERVER_PORT: '3000', SERVER_HOST: 'localhost' };
    const schema = {
      SERVER: {
        PORT: { type: 'number' },
        HOST: { type: 'string' },
      },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.SERVER).toBeDefined();
    expect(result.SERVER.PORT).toBe('3000');
    expect(result.SERVER.HOST).toBe('localhost');
  });

  it('should handle deeply nested schema structures', () => {
    const flatData = { AWS_ACCESS_KEY_ID: 'abc', AWS_REGION: 'us-east-1' };
    const schema = {
      AWS: {
        ACCESS: {
          KEY: { ID: { type: 'string' } },
        },
        REGION: { type: 'string' },
      },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.AWS).toBeDefined();
    expect((result.AWS as any).ACCESS.KEY.ID).toBe('abc');
    expect((result.AWS as any).REGION).toBe('us-east-1');
  });

  it('should use default values when flat key is missing', () => {
    const flatData = {};
    const schema = {
      PORT: { type: 'number', default: 3000 },
      HOST: { type: 'string', default: 'localhost' },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.PORT).toBe(3000);
    expect(result.HOST).toBe('localhost');
  });

  it('should use flat key value over default when both exist', () => {
    const flatData = { PORT: '8080' };
    const schema = {
      PORT: { type: 'number', default: 3000 },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.PORT).toBe('8080'); // flat data wins over default
  });

  it('should throw on missing required field', () => {
    const flatData = {};
    const schema = {
      PORT: { type: 'number', required: true },
    };

    expect(() => unflattenFromSchema(flatData, schema as any)).toThrow(
      "Required field 'PORT' is missing"
    );
  });

  it('should throw on missing required field inside nested group', () => {
    const flatData = {};
    const schema = {
      SERVER: {
        PORT: { type: 'number', required: true },
      },
    };

    expect(() => unflattenFromSchema(flatData, schema as any)).toThrow(
      "Required field 'SERVER_PORT' is missing"
    );
  });

  it('should handle root-level flat fields', () => {
    const flatData = { NODE_ENV: 'production', DEBUG: 'true' };
    const schema = {
      NODE_ENV: { type: 'string' },
      DEBUG: { type: 'boolean' },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.NODE_ENV).toBe('production');
    expect(result.DEBUG).toBe('true');
  });

  it('should handle mixed root fields and nested groups', () => {
    const flatData = {
      NODE_ENV: 'development',
      SERVER_PORT: '3000',
      SERVER_HOST: 'localhost',
    };
    const schema = {
      NODE_ENV: { type: 'string' },
      SERVER: {
        PORT: { type: 'number' },
        HOST: { type: 'string' },
      },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    expect(result.NODE_ENV).toBe('development');
    expect(result.SERVER).toBeDefined();
    expect(result.SERVER.PORT).toBe('3000');
    expect(result.SERVER.HOST).toBe('localhost');
  });

  it('should handle empty flat data with no defaults', () => {
    const flatData = {};
    const schema = {
      PORT: { type: 'number' },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    // Optional field with no default and no value → undefined
    expect(result.PORT).toBeUndefined();
  });

  it('should handle empty schema', () => {
    const result = unflattenFromSchema({ PORT: '3000' }, {});
    expect(result).toEqual({});
  });

  it('should handle string values that look like numbers', () => {
    const flatData = { SERVER_PORT: '3000' };
    const schema = {
      SERVER: {
        PORT: { type: 'string' },
      },
    };

    const result = unflattenFromSchema(flatData, schema as any);

    // unflattenFromSchema does NOT cast — it passes raw values
    expect(result.SERVER.PORT).toBe('3000');
  });
});

describe('addFlatAliasesToData', () => {
  it('should add flat alias for 2-level deep nested field', () => {
    const data: any = {
      AWS: {
        REGION: 'us-east-1',
      },
    };
    const schema: any = {
      AWS: {
        REGION: { type: 'string' },
      },
    };

    addFlatAliasesToData(data, schema);

    // Flat alias added: AWS.REGION stays as-is (already at group level)
    expect(data.AWS.REGION).toBe('us-east-1');
  });

  it('should add flat alias for 3-level deep nested field', () => {
    const data: any = {
      AWS: {
        ACCESS: { KEY: { ID: 'secret-id' } },
      },
    };
    const schema: any = {
      AWS: {
        ACCESS: { KEY: { ID: { type: 'string' } } },
      },
    };

    addFlatAliasesToData(data, schema);

    // Flat alias added
    expect(data.AWS.ACCESS_KEY_ID).toBe('secret-id');
    // Nested path still works
    expect(data.AWS.ACCESS.KEY.ID).toBe('secret-id');
  });

  it('should add multiple flat aliases for different depth levels', () => {
    const data: any = {
      AWS: {
        ACCESS: { KEY: { ID: 'secret-id' } },
        REGION: 'us-west-2',
      },
    };
    const schema: any = {
      AWS: {
        ACCESS: { KEY: { ID: { type: 'string' } } },
        REGION: { type: 'string' },
      },
    };

    addFlatAliasesToData(data, schema);

    expect(data.AWS.ACCESS_KEY_ID).toBe('secret-id');
    expect(data.AWS.REGION).toBe('us-west-2'); // 2-level stays as-is
    expect(data.AWS.ACCESS.KEY.ID).toBe('secret-id'); // deep path preserved
  });

  it('should do nothing when no schema is provided', () => {
    const data: any = { AWS: { REGION: 'us-east-1' } };

    addFlatAliasesToData(data, undefined);

    expect(data.AWS.REGION).toBe('us-east-1');
    // No flat aliases added
    expect(Object.keys(data.AWS)).toEqual(['REGION']);
  });

  it('should not add alias when nested value is undefined', () => {
    const data: any = {
      AWS: {
        ACCESS: { KEY: {} },
      },
    };
    const schema: any = {
      AWS: {
        ACCESS: { KEY: { ID: { type: 'string' } } },
      },
    };

    addFlatAliasesToData(data, schema);

    // ACCESS_KEY_ID should not be added since ID is undefined
    expect((data.AWS as any).ACCESS_KEY_ID).toBeUndefined();
  });

  it('should handle non-existent group in data gracefully', () => {
    const data: any = {};
    const schema: any = {
      AWS: {
        REGION: { type: 'string' },
      },
    };

    // Should not throw
    expect(() => addFlatAliasesToData(data, schema)).not.toThrow();
  });
});
