import type { EnvData, FieldSpec, SchemaNode } from '../types/index.js';
import { EnviumConfigError, EnviumValidationError } from '../errors.js';
import { isSafeKeyShape, safeGet, safeSet } from '../utils/safeObject.js';

const MAX_VALIDATION_DEPTH = 64;

export class NativeValidator {
  /**
   * Validates parsed data against the schema, applying defaults. Error messages
   * point at the dotted path and never include values.
   */
  static validate(data: EnvData, schema: SchemaNode, prefix = '', depth = 0): void {
    if (depth > MAX_VALIDATION_DEPTH) {
      throw new EnviumValidationError(
        `[Envium Validation] Schema exceeds the maximum depth of ${MAX_VALIDATION_DEPTH}.`,
        'ENVIUM_VALIDATION_DEPTH',
        prefix ? { path: prefix } : {}
      );
    }

    for (const key of Object.keys(schema)) {
      if (!isSafeKeyShape(key)) {
        throw new EnviumConfigError(`Unsafe schema key '${key.slice(0, 32)}'.`, 'ENVIUM_CONFIG_INVALID', {
          path: prefix ? `${prefix}.${key}` : key,
        });
      }

      const fieldOrNode = schema[key];
      if (fieldOrNode === undefined) continue;

      const dataValue = safeGet(data, key);
      const fullKey = prefix ? `${prefix}.${key}` : key;

      if (typeof fieldOrNode === 'object' && !('type' in fieldOrNode)) {
        if (dataValue !== undefined && (typeof dataValue !== 'object' || dataValue === null)) {
          throw new EnviumValidationError(
            `[Envium Validation] Expected group [${fullKey}] but received a scalar/primitive value.`,
            'ENVIUM_VALIDATION_GROUP',
            { path: fullKey }
          );
        }

        const nested = (dataValue ?? {}) as EnvData;
        NativeValidator.validate(nested, fieldOrNode as SchemaNode, fullKey, depth + 1);

        if (dataValue === undefined) {
          safeSet(data, key, nested);
        }
        continue;
      }

      const definition = fieldOrNode as FieldSpec;

      if (dataValue === undefined) {
        if (definition.default !== undefined) {
          if (typeof definition.default !== definition.type) {
            throw new EnviumConfigError(
              `[Envium Validation] Default for '${fullKey}' must be of type ${definition.type}.`,
              'ENVIUM_CONFIG_INVALID',
              { path: fullKey }
            );
          }
          safeSet(data, key, definition.default);
          continue;
        }

        if (definition.required) {
          const extraHelp = prefix
            ? `Ensure it exists and is defined INSIDE the [${prefix}] sub-group tag and not outside.`
            : 'The variable must be defined at the environment root without any parent groups.';

          throw new EnviumValidationError(
            `[Envium Validation] Missing required environment variable: '${fullKey}'. ${extraHelp}`,
            'ENVIUM_VALIDATION_MISSING',
            { path: fullKey }
          );
        }
        continue;
      }

      const actualType = typeof dataValue;
      if (actualType !== definition.type) {
        throw new EnviumValidationError(
          `[Envium Validation] Type mismatch in '${fullKey}'. Expected ${definition.type}, but got ${actualType}`,
          'ENVIUM_VALIDATION_TYPE',
          { path: fullKey }
        );
      }
    }
  }
}
