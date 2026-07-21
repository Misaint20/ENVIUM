import { describe, it, expect } from 'vitest';
import { Injector } from '../../src/core/Injector';
import { mergeFlattAndGrouped } from '../../src/utils/flattening/merge';

describe('⚠️ REAL CONFLICTS in env var resolution', () => {

  // ─── BUG 1: Orden de keys determina qué valor gana ──────────
  describe('🔴 BUG 1: Order-dependent flat vs grouped conflict', () => {
    it('SERVER_PORT primero, luego <SERVER> PORT — grouped gana', () => {
      // Orden: flat key primero, grouped después
      const parsed = {
        SERVER_PORT: '3000',
        SERVER: { PORT: 8080 }
      };
      const schema = { SERVER: { PORT: { type: 'number' } } };
      const result = Injector.unflattenAndMerge(parsed, schema, {});
      expect(result.SERVER.PORT).toBe(8080); // grouped gana
    });

    it('<SERVER> PORT primero, luego SERVER_PORT — grouped gana (fix)', () => {
      // Orden: grouped primero, flat después
      const parsed: any = {};
      parsed.SERVER = { PORT: 8080 };    // grouped primero
      parsed.SERVER_PORT = '3000';        // flat después

      const schema = { SERVER: { PORT: { type: 'number' } } };
      const result = Injector.unflattenAndMerge(parsed, schema, {});

      // FIXED: Groups always win regardless of order
      expect(result.SERVER.PORT).toBe(8080); // grouped gana siempre
    });

    it('CONFIRMACION: Son objetos iguales pero orden invertido', () => {
      const a = { SERVER_PORT: '3000', SERVER: { PORT: 8080 } };
      const b: any = {};
      b.SERVER = { PORT: 8080 };
      b.SERVER_PORT = '3000';

      expect(Object.keys(a)).toEqual(['SERVER_PORT', 'SERVER']);
      expect(Object.keys(b)).toEqual(['SERVER', 'SERVER_PORT']);
    });
  });

  // ─── BUG 2: Flat key sobreescribe grupo entero ─────────────
  describe('🔴 BUG 2: Flat key overwrites entire group object', () => {
    it('process.env.SERVER matches group name SERVER — group preserved (fix)', () => {
      const parsed = { SERVER: { PORT: 3000, DEBUG: true } };
      const schema = { SERVER: { PORT: { type: 'number' }, DEBUG: { type: 'boolean' } } };
      const processEnv = { SERVER: 'production' };

      const result = Injector.unflattenAndMerge(parsed, schema, processEnv);

      // FIXED: Group object is not overwritten by scalar
      expect(result.SERVER).toBeDefined();
      expect(typeof result.SERVER).toBe('object');
      expect(result.SERVER.PORT).toBe(3000);
      expect(result.SERVER.DEBUG).toBe(true);
    });
  });

  // ─── BUG 3: Schema-less mode no longer leaks system vars ───
  describe('🔴 BUG 3: Schema-less mode no longer leaks system vars', () => {
    it('caller controls what process.env keys are passed (fix)', () => {
      // The fix: unflattenAndMerge no longer defaults to process.env.
      // The caller (initialize()) passes process.env only when schema is provided.
      // System vars should never be passed to unflattenAndMerge.
      const parsed = { PORT: '3000', DATABASE_HOST: 'localhost' };

      // Simulate the new caller behavior: only pass relevant keys
      const relevantEnv: Record<string, string> = {};
      for (const key in parsed) {
        if (process.env[key] !== undefined) {
          relevantEnv[key] = process.env[key] as string;
        }
      }

      const result = Injector.unflattenAndMerge(parsed, undefined, relevantEnv);

      // DATABASE_HOST splits to DATABASE.HOST in schema-less mode
      expect((result as any).DATABASE).toBeDefined();
      expect((result as any).DATABASE.HOST).toBe('localhost');

      // When no env is passed, no system vars leak
      const resultNoEnv = Injector.unflattenAndMerge(parsed, undefined);
      expect((resultNoEnv as any).DATABASE.HOST).toBe('localhost');
      expect((resultNoEnv as any).npm).toBeUndefined();
    });
  });

  // ─── BUG 4: allowLeafFallback (no era bug real) ────────────
  describe('🔵 BUG 4: allowLeafFallback (no requiere fix)', () => {
    it('leaf fallback no pisa valores existentes en grouped', () => {
      const parsed = { SERVER: { PORT: 3000 } };
      const schema = { SERVER: { PORT: { type: 'number' } } };
      const processEnv = { PORT: '8080' };

      const result = Injector.unflattenAndMerge(parsed, schema, processEnv);

      // Leaf fallback respeta valores existentes
      expect(result.SERVER.PORT).toBe(3000);
    });
  });
});
