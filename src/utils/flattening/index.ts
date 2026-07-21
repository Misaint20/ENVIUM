/**
 * Flattening utilities — organized into focused sub-modules.
 *
 * - **path.ts**:   Navigation helpers (find, get, set nested paths)
 * - **merge.ts**:  Merge flat env vars into grouped structures
 * - **schema.ts**: Schema-driven unflattening and flat alias injection
 * - **aliases.ts**: Flat-to-nested / nested-to-flat conversion
 */

export { findNestedPath, setNestedValue, getNestedValue, inferNestedPath } from './path.js';
export { mergeFlattAndGrouped } from './merge.js';
export { unflattenFromSchema, addFlatAliasesToData } from './schema.js';
export { flattenObject, createFlatAliases } from './aliases.js';
