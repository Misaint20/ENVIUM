import type { EnvChanges, EnvData, EnviumConfig, EnviumLogger, SchemaNode } from '../types/index.js';
import type { DevStrategy } from '../security/DevStrategy.js';
import { loadEnvFiles, buildEnvData } from '../config/load.js';

export interface HotReloadOptions<T extends SchemaNode> {
  strategy: DevStrategy;
  config: EnviumConfig<T>;
  logger: EnviumLogger;
  getData(): EnvData;
  replaceData(next: EnvData): void;
  emit(event: EnvChanges<T>): void;
}

/** Watches for validated changes; invalid files never replace the live data. */
export function attachHotReload<T extends SchemaNode>(options: HotReloadOptions<T>): () => void {
  const { strategy, config, logger, getData, replaceData, emit } = options;

  const onReload = (): void => {
    try {
      const loaded = loadEnvFiles(config, logger);
      const next = buildEnvData(loaded, config);
      const current = getData();

      const keys: string[] = [];
      const changes: Record<string, { old: unknown; new: unknown }> = {};

      for (const key of new Set([...Object.keys(current), ...Object.keys(next)])) {
        const before = current[key];
        const after = next[key];
        if (!isDeepStrictEqual(before, after)) {
          keys.push(key);
          changes[key] = { old: before, new: after };
        }
      }

      if (keys.length === 0) return;

      replaceData(next);
      emit({ keys, changes, data: current });
    } catch (error) {
      logger.error('Hot-Reload rejected due to schema error:', (error as Error).message);
    }
  };

  strategy.on('reload', onReload);

  return () => {
    strategy.off('reload', onReload);
  };
}

function isDeepStrictEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => isDeepStrictEqual(value, b[index]));
  }

  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;

  return aKeys.every((key) =>
    isDeepStrictEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
  );
}
