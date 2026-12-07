import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { pathToFileURL } from 'node:url';
import { Parser } from '../core/Parser.js';
import { Injector } from '../core/Injector.js';
import { NativeValidator } from '../validation/NativeValidator.js';
import { DocGenerator } from '../generators/DocGenerator.js';
import { ExampleGen } from '../generators/ExampleGen.js';
import { TypeGen } from '../generators/TypeGen.js';
import { autoGroupEnvData, serializeEnv, serializeFlatEnv } from '../utils/envSerializer.js';
import { resolveLimits } from '../limits.js';
import { readFileLimited, resolveInside, writeFileAtomic } from '../utils/fsSafe.js';
import { redactTree } from '../utils/redact.js';
import { isSafeKeyShape, safeSet } from '../utils/safeObject.js';
import { DEFAULT_LIMITS } from '../limits.js';
import { VERSION } from '../version.js';
import type { EnvData, EnviumLogger, SchemaNode } from '../types/index.js';

const CONFIG_FILES = ['envium.config.ts', 'envium.config.js', 'envium.config.mjs', 'envium.config.cjs'];
const VALUE_FLAGS = new Set(['--min', '--output']);
const CLI_LOGGER: EnviumLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export interface CliIO {
  cwd: string;
  stdout(message: string): void;
  stderr(message: string): void;
}

interface ParsedArgs {
  command: string | undefined;
  flags: Set<string>;
  values: Map<string, string>;
  error?: string;
}

function parseArgs(argv: string[]): ParsedArgs {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  let command: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) continue;

    if (argument === '-h') {
      flags.add('--help');
      continue;
    }
    if (argument === '-v') {
      flags.add('--version');
      continue;
    }

    if (argument.startsWith('--')) {
      if (VALUE_FLAGS.has(argument)) {
        const value = argv[index + 1];
        if (value === undefined || value.startsWith('--')) {
          return { command, flags, values, error: `Missing value for ${argument}` };
        }
        values.set(argument, value);
        index += 1;
        continue;
      }

      flags.add(argument);
      continue;
    }

    if (command === undefined) {
      command = argument;
      continue;
    }

    return { command, flags, values, error: `Unexpected argument '${argument}'` };
  }

  return { command, flags, values };
}

function findConfigPath(cwd: string): string | null {
  for (const file of CONFIG_FILES) {
    for (const candidate of [nodePath.resolve(cwd, file), nodePath.resolve(cwd, 'src', file)]) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

async function loadSchema(cwd: string): Promise<SchemaNode> {
  const configPath = findConfigPath(cwd);
  if (!configPath) {
    throw new Error('No envium.config.(js|ts) found. Run `npx envium init` first.');
  }

  let module: { schema?: unknown; default?: { schema?: unknown } | unknown };

  try {
    module = (await import(pathToFileURL(configPath).href)) as typeof module;
  } catch (error) {
    // A `.js` config inside a project without `"type": "module"` is loaded as
    // CommonJS. Re-evaluate it as ESM so `export const schema` keeps working.
    if (configPath.endsWith('.js')) {
      const source = fs.readFileSync(configPath, 'utf8');
      const dataUrl = `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`;
      module = (await import(dataUrl)) as typeof module;
    } else {
      throw new Error(
        `Could not load ${nodePath.basename(configPath)}: ${(error as Error).message}. ` +
          'For TypeScript configs run the CLI with a Node version that supports type stripping.'
      );
    }
  }

  const fallback = module.default as { schema?: unknown } | undefined;
  const schema = module.schema ?? fallback?.schema ?? module.default;

  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    throw new Error(`The config at ${nodePath.basename(configPath)} does not export a schema object.`);
  }

  return schema as SchemaNode;
}

function readEnv(cwd: string): { path: string; content: string } {
  const envPath = resolveInside(cwd, '.env');
  const content = readFileLimited(envPath, DEFAULT_LIMITS.maxFileBytes);
  if (content === null) throw new Error('No .env file found.');
  return { path: envPath, content };
}

function normalizeToSchema(data: EnvData, insideGroup = false): EnvData {
  const result: EnvData = {};

  for (const key of Object.keys(data)) {
    const value = data[key];
    if (value === undefined) continue;

    if (typeof value === 'object' && value !== null) {
      safeSet(result, key, normalizeToSchema(value, true));
      continue;
    }

    if (key.includes('_') && !insideGroup) {
      const parts = key.split('_').filter(Boolean);
      if (!parts.every(isSafeKeyShape)) {
        safeSet(result, key, value);
        continue;
      }

      let current: EnvData = result;
      for (let index = 0; index < parts.length - 1; index += 1) {
        const part = parts[index];
        if (part === undefined) continue;
        const existing = current[part];
        if (typeof existing !== 'object' || existing === null) {
          safeSet(current, part, {});
        }
        current = current[part] as EnvData;
      }

      const leaf = parts[parts.length - 1];
      if (leaf !== undefined) safeSet(current, leaf, value);
      continue;
    }

    safeSet(result, key, value);
  }

  return result;
}

function buildSchemaString(schema: EnvData, indent = '  '): string {
  const lines: string[] = ['{'];

  for (const key of Object.keys(schema)) {
    const value = schema[key];
    if (value === undefined) continue;

    if (typeof value === 'object' && value !== null) {
      lines.push(`${indent}${key}: ${buildSchemaString(value, `${indent}  `)},`);
    } else {
      const type = typeof value;
      const fieldType = type === 'number' || type === 'boolean' ? type : 'string';
      lines.push(`${indent}${key}: { type: '${fieldType}', required: true },`);
    }
  }

  lines.push(`${indent.slice(2)}}`);
  return lines.join('\n');
}

function configTemplate(schemaString: string, typescript: boolean): string {
  return `// Envium Synchronization Schema\n// Values are intentionally omitted.\nexport const schema = ${schemaString}${typescript ? ' as const;' : ';'}\n`;
}

function helpText(): string {
  return `
  Envium CLI v${VERSION}

  Usage: envium <command> [options]

  Commands:
    init [--ts]                  Generate a base TypeScript or JavaScript config
    update [--dry-run] [--write] Regenerate the config from .env (preview by default)
    gen-docs                     Write ENV_DOCS.md from the config schema
    gen-assets                   Write .env.example and ENV_DOCS.md
    gen-types                    Write envium.d.ts type augmentations
    check                        Validate .env against the schema
    group [--min 2] [--write]    Group flat vars by prefix (preview by default)
    flatten [--output PATH] [--stdout]  Generate a flat env file for cloud deploys

  Global options:
    --help, -h                   Show this help
    --version, -v                Print the version

  Destructive commands write atomically, keep a .bak copy and never print values.
  `;
}

async function execute(command: string, parsed: ParsedArgs, io: CliIO): Promise<number> {
  const { cwd, stdout, stderr } = io;
  const write = parsed.flags.has('--write');
  const dryRun = parsed.flags.has('--dry-run') || !write;
  const limits = resolveLimits();

  if (command === 'init') {
    const typescript = parsed.flags.has('--ts');
    const extension = typescript ? 'ts' : 'js';
    const existing = findConfigPath(cwd);
    const configPath = resolveInside(cwd, `envium.config.${extension}`);
    const envPath = resolveInside(cwd, '.env');

    if (existing) {
      stdout('Configuration already exists.');
      if (!fs.existsSync(envPath)) {
        const schema = await loadSchema(cwd);
        ExampleGen.generate(schema, envPath);
        stdout('Created .env template from the existing schema.');
      }
      return 0;
    }

    const content = readFileLimited(envPath, limits.maxFileBytes);
    let schemaString: string;

    if (content !== null && content.trim() !== '') {
      const parsedEnv = Parser.parse(content, { limits, onDuplicate: 'warn', logger: CLI_LOGGER, source: envPath });
      schemaString = buildSchemaString(normalizeToSchema(parsedEnv.data));
      stdout(`Created envium.config.${extension} from .env (values omitted).`);
    } else {
      schemaString = buildSchemaString({
        PORT: 3000,
        DATABASE: { HOST: '', USER: '' },
      });
      stdout(`Created envium.config.${extension} with an example schema.`);
    }

    writeFileAtomic(configPath, configTemplate(schemaString, typescript), { mode: 0o644, backup: false });
    return 0;
  }

  if (command === 'update') {
    const { path: envPath, content } = readEnv(cwd);
    const parsedEnv = Parser.parse(content, { limits, onDuplicate: 'warn', logger: CLI_LOGGER, source: envPath });
    const schemaString = buildSchemaString(normalizeToSchema(parsedEnv.data));
    const typescript = (findConfigPath(cwd) ?? '').endsWith('.ts');
    const template = configTemplate(schemaString, typescript);

    if (dryRun) {
      stdout('[preview] Config update (no file changes). Use --write to apply.');
      stdout(template);
      return 0;
    }

    const configPath = findConfigPath(cwd) ?? resolveInside(cwd, `envium.config.${typescript ? 'ts' : 'js'}`);
    writeFileAtomic(configPath, template, { mode: 0o644 });
    stdout(`Updated ${nodePath.relative(cwd, configPath)} and synced new variables from .env.`);
    return 0;
  }

  if (command === 'gen-docs') {
    const schema = await loadSchema(cwd);
    const output = resolveInside(cwd, 'ENV_DOCS.md');
    DocGenerator.generateMD(schema, output);
    stdout('ENV_DOCS.md synced from the config schema.');
    return 0;
  }

  if (command === 'gen-assets') {
    const schema = await loadSchema(cwd);
    ExampleGen.generate(schema, resolveInside(cwd, '.env.example'));
    DocGenerator.generateMD(schema, resolveInside(cwd, 'ENV_DOCS.md'));
    stdout('.env.example and ENV_DOCS.md synced from the config schema.');
    return 0;
  }

  if (command === 'gen-types') {
    const schema = await loadSchema(cwd);
    TypeGen.generate(schema, resolveInside(cwd, 'envium.d.ts'));
    stdout('envium.d.ts generated with ProcessEnv and EnviumSchema augmentations.');
    return 0;
  }

  if (command === 'check') {
    const schema = await loadSchema(cwd);
    const { path: envPath, content } = readEnv(cwd);
    const parsedEnv = Parser.parse(content, { limits, onDuplicate: 'error', logger: CLI_LOGGER, source: envPath });
    const merged = Injector.unflattenAndMerge(parsedEnv.data, schema, undefined, { autocast: 'schema' });
    NativeValidator.validate(merged, schema);
    stdout('Your .env file strictly complies with the defined schema.');
    return 0;
  }

  if (command === 'group') {
    const { path: envPath, content } = readEnv(cwd);
    const minimum = Number(parsed.values.get('--min') ?? 2);
    if (!Number.isInteger(minimum) || minimum < 1) {
      throw new Error('--min must be a positive integer.');
    }

    const parsedEnv = Parser.parse(content, { limits, onDuplicate: 'warn', logger: CLI_LOGGER, source: envPath });
    const grouped = autoGroupEnvData(parsedEnv.data, minimum);
    const nextContent = serializeEnv(grouped);

    if (nextContent === content) {
      stdout('No changes needed: flat variables are already organized.');
      return 0;
    }

    if (dryRun) {
      stdout('[preview] Grouped structure (values redacted). Use --write to apply.');
      stdout(serializeEnv(redactTree(grouped, () => true)));
      return 0;
    }

    writeFileAtomic(envPath, nextContent, { mode: 0o600 });
    stdout('Flat env vars auto-grouped by prefix. A .bak backup was created.');
    return 0;
  }

  if (command === 'flatten') {
    const { path: envPath, content } = readEnv(cwd);
    const parsedEnv = Parser.parse(content, { limits, onDuplicate: 'warn', logger: CLI_LOGGER, source: envPath });
    const flatContent = serializeFlatEnv(parsedEnv.data);

    if (parsed.flags.has('--stdout')) {
      stdout(flatContent);
      return 0;
    }

    const output = resolveInside(cwd, parsed.values.get('--output') ?? '.env.production');
    writeFileAtomic(output, flatContent, { mode: 0o600 });
    stdout(`Flat env generated at ${nodePath.relative(cwd, output)}.`);
    return 0;
  }

  stderr(`Unknown command '${command}'.`);
  stderr(helpText());
  return 1;
}

/**
 * Runs the CLI without touching process.exit, so tests and embedders can call
 * it directly. Returns the exit code.
 */
export async function run(argv: string[], overrides: Partial<CliIO> = {}): Promise<number> {
  const io: CliIO = {
    cwd: overrides.cwd ?? process.cwd(),
    stdout: overrides.stdout ?? ((message: string) => process.stdout.write(`${message}\n`)),
    stderr: overrides.stderr ?? ((message: string) => process.stderr.write(`${message}\n`)),
  };

  const parsed = parseArgs(argv);

  if (parsed.error) {
    io.stderr(`[Envium] ${parsed.error}`);
    io.stderr(helpText());
    return 1;
  }

  if (parsed.flags.has('--version') || parsed.command === 'version') {
    io.stdout(VERSION);
    return 0;
  }

  if (!parsed.command || parsed.command === 'help' || parsed.flags.has('--help')) {
    io.stdout(helpText());
    return 0;
  }

  try {
    return await execute(parsed.command, parsed, io);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`[Envium] ${message}`);
    return 1;
  }
}
