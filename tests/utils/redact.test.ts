import { describe, it, expect } from 'vitest';
import { createRedactor, redactTree, REDACTED } from '../../src/utils/redact.js';
import type { EnvData } from '../../src/types/index.js';

describe('redaction', () => {
  it('applies the default secret heuristic', () => {
    const isSensitive = createRedactor();
    expect(isSensitive('DB_PASSWORD')).toBe(true);
    expect(isSensitive('ACCESS_TOKEN')).toBe(true);
    expect(isSensitive('PRIVATE_KEY')).toBe(true);
    expect(isSensitive('API_KEY')).toBe(true);
    expect(isSensitive('DSN')).toBe(true);
    expect(isSensitive('PORT')).toBe(false);
    expect(isSensitive('HOST')).toBe(false);
  });

  it('supports fragment arrays, regexps and predicates', () => {
    expect(createRedactor(['PASS', 'TOKEN'])('MY_PASSWORD')).toBe(true);
    expect(createRedactor(['PASS'])('PORT')).toBe(false);

    const regex = createRedactor(/^SECRET_/);
    expect(regex('SECRET_VALUE')).toBe(true);
    expect(regex('SECRET_VALUE')).toBe(true); // lastIndex is reset for global regexes
    expect(regex('MY_SECRET')).toBe(false);

    const predicate = createRedactor((key) => key === 'CUSTOM');
    expect(predicate('CUSTOM')).toBe(true);
    expect(predicate('OTHER')).toBe(false);
  });

  it('redacts nested leaves and replaces them with the marker', () => {
    const data: EnvData = {
      PORT: 3000,
      DB: { HOST: 'localhost', PASSWORD: 'secret' },
      TOKEN: 'abc',
    };

    const redacted = redactTree(data, createRedactor());
    expect(redacted).toEqual({
      PORT: 3000,
      DB: { HOST: 'localhost', PASSWORD: REDACTED },
      TOKEN: REDACTED,
    });
    expect(data.DB.PASSWORD).toBe('secret');
  });

  it('handles cycles without throwing', () => {
    const data = { PORT: 3000 } as EnvData & { SELF?: unknown };
    data.SELF = data;
    expect(() => redactTree(data, createRedactor())).not.toThrow();
  });
});
