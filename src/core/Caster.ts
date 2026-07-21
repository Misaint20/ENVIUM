export class Caster {
  /**
   * Regex that matches only simple decimal integers and floats.
   * Rejects hex (0x...), binary (0b...), octal (0o...), scientific notation (1e999),
   * Infinity, NaN, and other non-standard number representations.
   */
  private static readonly NUMBER_REGEX = /^-?\d+(\.\d+)?$/;

  /**
   * Casts a string to its native boolean or number representation.
   * If it doesn't match either, it returns the original string.
   */
  static cast(value: string): string | number | boolean {
    if (/^(true|false)$/i.test(value)) {
      return value.toLowerCase() === 'true';
    }
    if (Caster.NUMBER_REGEX.test(value.trim())) {
      return Number(value);
    }
    return value;
  }
}
