import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { run } from '../../src/cli/run.js';
import { VERSION } from '../../src/version.js';

const temporaryDirectories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-cli-'));
  temporaryDirectories.push(directory);
  return directory;
}

function capture() {
  const output: string[] = [];
  return {
    output,
    write: (message: string) => output.push(message),
  };
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('Envium CLI', () => {
  it('prints help and version', async () => {
    const out = capture();
    expect(await run(['--version'], { stdout: out.write, stderr: out.write })).toBe(0);
    expect(out.output.join('\n')).toContain(VERSION);

    const help = capture();
    expect(await run(['--help'], { stdout: help.write, stderr: help.write })).toBe(0);
    expect(help.output.join('\n')).toContain('Usage: envium');
  });

  it('generates a config without leaking values, then validates and documents it', async () => {
    const directory = tempDir();
    fs.writeFileSync(
      nodePath.join(directory, '.env'),
      'DATABASE_HOST=localhost\nDATABASE_PASSWORD=super-secret\nPORT=3000\n'
    );

    const io = capture();
    expect(await run(['init'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(0);

    const config = fs.readFileSync(nodePath.join(directory, 'envium.config.js'), 'utf8');
    expect(config).toContain('PASSWORD');
    expect(config).not.toContain('super-secret');

    expect(await run(['check'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(0);
    expect(await run(['gen-docs'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(0);
    expect(fs.existsSync(nodePath.join(directory, 'ENV_DOCS.md'))).toBe(true);

    expect(await run(['gen-types'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(0);
    expect(fs.readFileSync(nodePath.join(directory, 'envium.d.ts'), 'utf8')).toContain('interface EnviumSchema');
  });

  it('previews grouping without values and writes atomically with a backup', async () => {
    const directory = tempDir();
    const envPath = nodePath.join(directory, '.env');
    fs.writeFileSync(envPath, 'AWS_REGION=us-east-1\nAWS_SECRET=super-secret\nPORT=3000\n');

    const preview = capture();
    expect(await run(['group'], { cwd: directory, stdout: preview.write, stderr: preview.write })).toBe(0);
    const previewText = preview.output.join('\n');
    expect(previewText).toContain('<AWS>');
    expect(previewText).not.toContain('super-secret');
    expect(fs.readFileSync(envPath, 'utf8')).toContain('AWS_REGION=us-east-1');

    expect(await run(['group', '--write'], { cwd: directory, stdout: preview.write, stderr: preview.write })).toBe(0);
    expect(fs.readFileSync(envPath, 'utf8')).toContain('REGION=us-east-1');

    const backup = fs.readFileSync(`${envPath}.bak`, 'utf8');
    expect(backup).toContain('AWS_REGION=us-east-1');

    if (process.platform !== 'win32') {
      expect(fs.statSync(envPath).mode & 0o777).toBe(0o600);
    }
  });

  it('refuses to write outside the project directory', async () => {
    const directory = tempDir();
    const outside = nodePath.join(nodePath.dirname(directory), 'envium-escape.env');
    fs.writeFileSync(nodePath.join(directory, '.env'), 'PORT=3000\n');

    const io = capture();
    const code = await run(['flatten', '--output', '../envium-escape.env'], {
      cwd: directory,
      stdout: io.write,
      stderr: io.write,
    });

    expect(code).toBe(1);
    expect(io.output.join('\n')).toContain('outside the project directory');
    expect(fs.existsSync(outside)).toBe(false);
  });

  it('returns a non-zero exit code for unknown commands and invalid env files', async () => {
    const directory = tempDir();
    const io = capture();

    expect(await run(['nope'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(1);
    expect(await run(['check'], { cwd: directory, stdout: io.write, stderr: io.write })).toBe(1);
  });
});
