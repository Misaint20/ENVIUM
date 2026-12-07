import type { EnvData, SchemaNode } from '../../types/index.js';
import { EnviumConfigError } from '../../errors.js';
import { isSafeKeyShape, safeSet } from '../safeObject.js';

/** Hard cap for schema/data traversal, independent of the parse limits. */
export const MAX_SCHEMA_DEPTH = 64;

export function inferNestedPath(flatKey: string): string[] {
  const parts = flatKey.split('_');

  if (parts.length <= 1) return [flatKey];
  if (parts.some((part) => !isSafeKeyShape(part))) return [flatKey];

  return parts;
}

export function setNestedValue(obj: EnvData, path: readonly string[], value: unknown): void {
  if (path.length === 0) return;

  let current: EnvData = obj;

  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = path[index];
    if (segment === undefined) continue;

    if (!isSafeKeyShape(segment)) {
      throw new EnviumConfigError(`Unsafe path segment '${segment.slice(0, 32)}'.`, 'ENVIUM_CONFIG_INVALID', {
        path: path.join('.'),
      });
    }

    const existing = Object.prototype.hasOwnProperty.call(current, segment) ? current[segment] : undefined;

    if (typeof existing !== 'object' || existing === null || Array.isArray(existing)) {
      const created: EnvData = {};
      safeSet(current, segment, created);
      current = created;
    } else {
      current = existing as EnvData;
    }
  }

  const leaf = path[path.length - 1];
  if (leaf !== undefined) safeSet(current, leaf, value);
}

export function getNestedValue(obj: EnvData, path: readonly string[]): unknown {
  let current: unknown = obj;

  for (const segment of path) {
    if (!isSafeKeyShape(segment)) return undefined;
    if (typeof current !== 'object' || current === null) return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

function findNestedLeafPaths(
  flatKey: string,
  schema: SchemaNode,
  currentPath: readonly string[],
  depth: number,
  visited: WeakSet<object>
): string[][] {
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new EnviumConfigError('Schema exceeds the maximum supported depth.', 'ENVIUM_VALIDATION_DEPTH');
  }
  if (visited.has(schema)) {
    throw new EnviumConfigError('Schema contains a circular reference.', 'ENVIUM_CONFIG_INVALID');
  }
  visited.add(schema);

  let matches: string[][] = [];

  for (const key of Object.keys(schema)) {
    const node = schema[key];
    const nodePath = [...currentPath, key];

    if (node === undefined) continue;
    if (!isSafeKeyShape(key)) {
      throw new EnviumConfigError(`Unsafe schema key '${key.slice(0, 32)}'.`, 'ENVIUM_CONFIG_INVALID', {
        path: nodePath.join('.'),
      });
    }

    if (typeof node === 'object' && 'type' in node) {
      if (key === flatKey) matches.push(nodePath);
    } else if (typeof node === 'object') {
      matches = matches.concat(
        findNestedLeafPaths(flatKey, node as SchemaNode, nodePath, depth + 1, visited)
      );
    }
  }

  visited.delete(schema);
  return matches;
}

/**
 * Maps a flat key (`SERVER_PORT`) to its schema path (`['SERVER','PORT']`).
 * Ambiguous leaf fallbacks are skipped with a warning instead of guessing.
 */
export function findNestedPath(
  flatKey: string,
  schema: SchemaNode,
  currentPath: readonly string[] = [],
  allowLeafFallback = true,
  depth = 0,
  visited = new WeakSet<object>()
): string[] | null {
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new EnviumConfigError('Schema exceeds the maximum supported depth.', 'ENVIUM_VALIDATION_DEPTH');
  }
  if (visited.has(schema)) {
    throw new EnviumConfigError('Schema contains a circular reference.', 'ENVIUM_CONFIG_INVALID');
  }
  visited.add(schema);

  for (const key of Object.keys(schema)) {
    const node = schema[key];
    if (node === undefined) continue;
    if (!isSafeKeyShape(key)) {
      throw new EnviumConfigError(`Unsafe schema key '${key.slice(0, 32)}'.`, 'ENVIUM_CONFIG_INVALID');
    }

    const testPath = [...currentPath, key];
    if (testPath.join('_') === flatKey) {
      visited.delete(schema);
      return testPath;
    }

    if (typeof node === 'object' && !('type' in node)) {
      // Leaf fallback only makes sense once, at the whole-schema level; running it
      // per subtree would pick the first of several ambiguous leaves silently.
      const found = findNestedPath(flatKey, node as SchemaNode, testPath, false, depth + 1, visited);
      if (found) {
        visited.delete(schema);
        return found;
      }
    }
  }

  visited.delete(schema);

  if (allowLeafFallback) {
    const leafHits = findNestedLeafPaths(flatKey, schema, currentPath, depth, new WeakSet());
    if (leafHits.length === 1) return leafHits[0] ?? null;
    if (leafHits.length > 1) {
      const paths = leafHits.map((path) => path.join('.')).join(', ');
      console.warn(`[Envium] Ambiguous leaf key '${flatKey}' matches multiple schema paths: ${paths}. Skipping.`);
    }
  }

  return null;
}
