export class Caster {
  /**
   * Matches plain decimal integers and floats. Hex, binary, octal, scientific
   * notation, Infinity and NaN never match.
   */
  private static readonly NUMBER_REGEX = /^-?\d+(\.\d+)?$/;

  /** Integers longer than this are kept as strings to avoid precision loss (IDs, accounts). */
  private static readonly MAX_INTEGER_DIGITS = 15;

  /**
   * Casts a string to boolean or number when it is safe to do so.
   *
   * Values that would lose information stay as strings:
   * - leading zeros (`"007"`, zip codes, phone numbers)
   * - integers with more than 15 digits (account IDs, snowflakes)
   * - numbers that overflow to Infinity or leave the safe integer range
   *
   * @example
   * ```ts
   * Caster.cast('3000');      // 3000
   * Caster.cast('true');      // true
   * Caster.cast('007');       // '007'
   * Caster.cast('1e999');     // '1e999'
   * ```
   */
  static cast(value: string): string | number | boolean {
    const trimmed = value.trim();

    if (/^(true|false)$/i.test(trimmed)) {
      return trimmed.toLowerCase() === 'true';
    }

    if (!Caster.NUMBER_REGEX.test(trimmed)) {
      return value;
    }

    const unsigned = trimmed.startsWith('-') ? trimmed.slice(1) : trimmed;
    const integerPart = unsigned.split('.')[0] ?? '';

    // Preserve identifiers with leading zeros.
    if (integerPart.length > 1 && integerPart.startsWith('0')) {
      return value;
    }

    // Preserve integers that cannot be represented exactly.
    if (integerPart.length > Caster.MAX_INTEGER_DIGITS) {
      return value;
    }

    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) {
      return value;
    }

    if (Number.isInteger(numeric) && !Number.isSafeInteger(numeric)) {
      return value;
    }

    return numeric;
  }
}
