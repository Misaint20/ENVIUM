import { describe, it, expect } from 'vitest';
import {
  assertSafeKey,
  assertSafePath,
  deepFreeze,
  isDangerousKey,
  isPlainObject,
  isSafeKeyShape,
  safeDelete,
  safeGet,
  safeSet,
} from '../../src/utils/safeObject.js';
import { EnviumConfigError, EnviumSecurityError } from '../../src/errors.js';

describe('safeObject', () => {
  it('identifies dangerous and invalid keys', () => {
    expect(isDangerousKey('__proto__')).toBe(true);
    expect(isDangerousKey('CONSTRUCTOR')).toBe(true);
    expect(isDangerousKey('PORT')).toBe(false);
    expect(isSafeKeyShape('PORT_1')).toBe(true);
    expect(isSafeKeyShape('1PORT')).toBe(false);
    expect(isSafeKeyShape('')).toBe(false);
    expect(isSafeKeyShape('HAS-DASH')).toBe(false);
    expect(isSafeKeyShape('A'.repeat(129))).toBe(false);
    expect(isSafeKeyShape('A\u0000B')).toBe(false);
  });

  it('throws coded errors for unsafe keys and paths', () => {
    expect(() => assertSafeKey('__proto__')).toThrow(EnviumSecurityError);
    expect(() => assertSafeKey('a'.repeat(200))).toThrow(/Unsafe/);
    expect(() => assertSafePath(['OK', '__proto__'])).toThrow(EnviumConfigError);
    expect(() => assertSafePath(['OK', 'NESTED'])).not.toThrow();
  });

  it('assigns own properties without prototype pollution', () => {
    const target: Record<string, unknown> = {};
    safeSet(target, 'PORT', 3000);
    expect(Object.getOwnPropertyDescriptor(target, 'PORT')).toMatchObject({ enumerable: true, value: 3000 });
    expect(() => safeSet(target, '__proto__', {})).toThrow();

    const parsed = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(true);
    expect(safeGet(parsed, '__proto__')).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('reads only own properties and deletes safely', () => {
    const target: Record<string, unknown> = { PORT: 3000 };
    expect(safeGet(target, 'PORT')).toBe(3000);
    expect(safeGet(target, 'toString')).toBeUndefined();
    expect(safeGet(undefined, 'PORT')).toBeUndefined();

    safeDelete(target, 'PORT');
    expect(target.PORT).toBeUndefined();
    safeDelete(target, '__proto__');
    expect(Object.getPrototypeOf(target)).toBe(Object.prototype);
  });

  it('freezes object graphs and handles cycles', () => {
    const node: Record<string, unknown> = { value: 1 };
    node.self = node;
    deepFreeze(node);
    expect(Object.isFrozen(node)).toBe(true);
    expect(deepFreeze(42)).toBe(42);
    expect(deepFreeze(null)).toBeNull();
  });

  it('detects plain objects', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject('x')).toBe(false);
  });
});
