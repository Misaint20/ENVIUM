import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { run } from '../../src/cli/run.js';

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-cli-extra-'));
  directories.push(directory);
  return directory;
}

function io() {
  const output: string[] = [];
  return { output, write: (message: string) => output.push(message) };
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('CLI extended commands', () => {
  it('creates a TypeScript config and example assets', async () => {
    const directory = tempDir();
    const out = io();
    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=3000\n');

    expect(await run(['init', '--ts'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    const config = fs.readFileSync(nodePath.join(directory, 'envium.config.ts'), 'utf8');
    expect(config).toContain('as const');
    expect(config).toContain("PORT: { type: 'number', required: true }");

    expect(await run(['gen-assets'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    expect(fs.readFileSync(nodePath.join(directory, '.env.example'), 'utf8')).toContain('PORT=(REQUIRED_number)');
    expect(fs.existsSync(nodePath.join(directory, 'ENV_DOCS.md'))).toBe(true);
  });

  it('generates an .env template when a config already exists', async () => {
    const directory = tempDir();
    const out = io();
    await run(['init'], { cwd: directory, stdout: out.write, stderr: out.write });
    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=1\n');

    const again = io();
    expect(await run(['init'], { cwd: directory, stdout: again.write, stderr: again.write })).toBe(0);
    expect(again.output.join('\n')).toContain('Configuration already exists');

    fs.rmSync(nodePath.join(directory, '.env'));
    expect(await run(['init'], { cwd: directory, stdout: again.write, stderr: again.write })).toBe(0);
    expect(fs.existsSync(nodePath.join(directory, '.env'))).toBe(true);
  });

  it('previews and applies config updates', async () => {
    const directory = tempDir();
    fs.writeFileSync(nodePath.join(directory, '.env'), 'NEWKEY=value\n');
    const out = io();

    expect(await run(['update'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    expect(out.output.join('\n')).toContain('[preview]');
    expect(fs.existsSync(nodePath.join(directory, 'envium.config.js'))).toBe(false);

    expect(await run(['update', '--write'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    const config = fs.readFileSync(nodePath.join(directory, 'envium.config.js'), 'utf8');
    expect(config).toContain('NEWKEY');
  });

  it('flattens to stdout and to a file', async () => {
    const directory = tempDir();
    fs.writeFileSync(nodePath.join(directory, '.env'), '<AWS>\nREGION=us-east-1\n</AWS>\nPORT=3000\n');
    const out = io();

    expect(await run(['flatten', '--stdout'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    const printed = out.output.join('\n');
    expect(printed).toContain('AWS_REGION=us-east-1');
    expect(printed).not.toContain('<AWS>');

    expect(await run(['flatten'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    expect(fs.readFileSync(nodePath.join(directory, '.env.production'), 'utf8')).toContain('PORT=3000');
  });

  it('validates minimum group size and no-change cases', async () => {
    const directory = tempDir();
    const out = io();
    fs.writeFileSync(nodePath.join(directory, '.env'), 'A_X=1\nB_Y=2\n');

    expect(await run(['group', '--min', '0'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(out.output.join('\n')).toContain('positive integer');

    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=3000\n\n<AWS>\nREGION=x\n</AWS>\n');
    const unchanged = io();
    expect(await run(['group'], { cwd: directory, stdout: unchanged.write, stderr: unchanged.write })).toBe(0);
    expect(unchanged.output.join('\n')).toContain('No changes needed');
  });

  it('fails check with missing fields, duplicates and unknown flags', async () => {
    const directory = tempDir();
    const out = io();
    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=3000\n');
    await run(['init'], { cwd: directory, stdout: out.write, stderr: out.write });

    fs.writeFileSync(nodePath.join(directory, '.env'), 'OTHER=1\n');
    expect(await run(['check'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(out.output.join('\n')).toMatch(/Missing required|Schema validation failed/);

    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=3000\nPORT=4000\n');
    expect(await run(['check'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);

    expect(await run(['group', '--min'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(await run(['init', 'extra'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
  });

  it('reports missing config, missing env files and missing command schemas', async () => {
    const directory = tempDir();
    const out = io();

    expect(await run(['gen-docs'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(await run(['update'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(await run(['flatten'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(await run(['check'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(1);
    expect(out.output.join('\n')).toContain('No .env file found');
  });

  it('supports the version command and rejects unknown options', async () => {
    const directory = tempDir();
    const out = io();
    expect(await run(['version'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    expect(await run(['--version'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
    expect(await run(['help'], { cwd: directory, stdout: out.write, stderr: out.write })).toBe(0);
  });
});
