import type { EnvData, SchemaNode } from '../../types/index.js';

export function inferNestedPath(flatKey: string): string[] {
  return flatKey.split('_');
}

export function setNestedValue(obj: EnvData, path: string[], value: any): void {
  let current = obj;

  for (let i = 0; i < path.length - 1; i++) {
    const segment = path[i];
    if (!current[segment] || typeof current[segment] !== 'object') {
      current[segment] = {};
    }
    current = current[segment] as EnvData;
  }

  current[path[path.length - 1]] = value;
}

export function getNestedValue(obj: EnvData, path: string[]): any {
  let current: any = obj;
  for (const segment of path) {
    if (!current || typeof current !== 'object') {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function findNestedLeafPaths(
  flatKey: string,
  schema: SchemaNode,
  currentPath: string[] = []
): string[][] {
  let matches: string[][] = [];

  for (const key in schema) {
    const node = schema[key];
    const nodePath = [...currentPath, key];

    if (typeof node === 'object' && node !== null && 'type' in node) {
      if (key === flatKey) {
        matches.push(nodePath);
      }
    } else if (typeof node === 'object' && node !== null) {
      matches = matches.concat(findNestedLeafPaths(flatKey, node as SchemaNode, nodePath));
    }
  }

  return matches;
}

export function findNestedPath(
  flatKey: string,
  schema: SchemaNode,
  currentPath: string[] = [],
  allowLeafFallback = true
): string[] | null {
  for (const key in schema) {
    const node = schema[key];
    const testPath = [...currentPath, key];
    const testFlatKey = testPath.join('_');

    if (testFlatKey === flatKey) {
      return testPath;
    }

    if (typeof node === 'object' && node !== null && !('type' in node)) {
      const found = findNestedPath(flatKey, node as SchemaNode, testPath, allowLeafFallback);
      if (found) return found;
    }
  }

  if (allowLeafFallback) {
    const leafHits = findNestedLeafPaths(flatKey, schema, currentPath);
    if (leafHits.length === 1) {
      return leafHits[0];
    }
    if (leafHits.length > 1) {
      const paths = leafHits.map(p => p.join('.')).join(', ');
      console.warn(`[Envium] Ambiguous leaf key '${flatKey}' matches multiple schema paths: ${paths}. Skipping.`);
    }
  }

  return null;
}
