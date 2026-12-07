import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { DocGenerator } from '../../src/generators/DocGenerator.js';
import { ExampleGen } from '../../src/generators/ExampleGen.js';
import { TypeGen } from '../../src/generators/TypeGen.js';
import type { SchemaNode } from '../../src/types/index.js';

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-generators-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

const schema: SchemaNode = {
  APP: { NAME: { type: 'string', required: true, description: 'App | name' } },
  AWS: {
    ACCESS: { KEY: { ID: { type: 'string', required: true } } },
    REGION: { type: 'string', default: 'us-east-1' },
  },
  OPTIONAL: { type: 'boolean' },
};

describe('generators with nested schemas', () => {
  it('documents nested paths and escapes table pipes', () => {
    const directory = tempDir();
    const output = nodePath.join(directory, 'docs.md');
    DocGenerator.generateMD(schema, output);
    const content = fs.readFileSync(output, 'utf8');
    expect(content).toContain('| `AWS_ACCESS_KEY_ID` | `string` | Yes |');
    expect(content).toContain('App \\| name');
  });

  it('generates nested .env.example groups', () => {
    const directory = tempDir();
    const output = nodePath.join(directory, '.env.example');
    ExampleGen.generate(schema, output);
    const content = fs.readFileSync(output, 'utf8');
    expect(content).toContain('<AWS>');
    expect(content).toContain('REGION=us-east-1');
    expect(content).toContain('ID=(REQUIRED_string)');
    expect(content).toContain('OPTIONAL=');
  });

  it('generates nested type augmentations', () => {
    const directory = tempDir();
    const output = nodePath.join(directory, 'envium.d.ts');
    TypeGen.generate(schema, output);
    const content = fs.readFileSync(output, 'utf8');
    expect(content).toContain('AWS: {');
    expect(content).toContain('ACCESS: {');
    expect(content).toContain('ID: string;');
    expect(content).toContain('OPTIONAL?: boolean;');
    expect(content).toContain("declare module 'envium-js'");
  });

  it('stops at the depth guard', () => {
    const directory = tempDir();
    let deep: SchemaNode = { LEAF: { type: 'string' } };
    for (let index = 0; index < 70; index += 1) deep = { NESTED: deep };

    expect(() => TypeGen.generate(deep, nodePath.join(directory, 'deep.d.ts'))).not.toThrow();
    expect(() => ExampleGen.generate(deep, nodePath.join(directory, 'deep.env'))).not.toThrow();
    expect(() => DocGenerator.generateMD(deep, nodePath.join(directory, 'deep.md'))).not.toThrow();
  });
});
