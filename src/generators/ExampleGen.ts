import type { FieldSpec, SchemaNode } from '../types/index.js';
import * as fs from 'node:fs';

export class ExampleGen {
  /** Writes a `.env.example` template that never contains real values. */
  static generate(schema: SchemaNode, outputPath: string = '.env.example'): void {
    const lines = ExampleGen.entries(schema);
    fs.writeFileSync(outputPath, `${lines.join('\n').trim()}\n`, 'utf8');
  }

  private static placeholder(field: FieldSpec): string {
    if (field.default !== undefined) return String(field.default);
    if (field.required) return `(REQUIRED_${field.type})`;
    return '';
  }

  private static entries(schema: SchemaNode, depth = 0): string[] {
    if (depth > 64) return [];

    const root: string[] = [];
    const groups: string[] = [];

    for (const key of Object.keys(schema)) {
      const node = schema[key];
      if (node === undefined) continue;

      if (typeof node === 'object' && !('type' in node)) {
        groups.push(`<${key}>`);
        groups.push(...ExampleGen.groupEntries(node as SchemaNode, depth + 1));
        groups.push(`</${key}>`, '');
      } else {
        const field = node as FieldSpec;
        if (field.description) root.push(`# ${field.description}`);
        if (field.required) root.push('# REQUIRED');
        root.push(`${key}=${ExampleGen.placeholder(field)}`, '');
      }
    }

    return [...root, ...groups];
  }

  private static groupEntries(schema: SchemaNode, depth: number): string[] {
    const lines: string[] = [];

    for (const key of Object.keys(schema)) {
      const node = schema[key];
      if (node === undefined) continue;

      if (typeof node === 'object' && !('type' in node)) {
        lines.push(`<${key}>`, ...ExampleGen.groupEntries(node as SchemaNode, depth + 1), `</${key}>`);
        continue;
      }

      const field = node as FieldSpec;
      if (field.description) lines.push(`# ${field.description}`);
      if (field.required) lines.push('# REQUIRED');
      lines.push(`${key}=${ExampleGen.placeholder(field)}`, '');
    }

    return lines;
  }
}
