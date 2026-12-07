import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { readFileLimited, resolveInside, writeFileAtomic } from '../../src/utils/fsSafe.js';
import { EnviumError } from '../../src/errors.js';

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-fs-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('filesystem helpers', () => {
  it('resolves paths inside the project and rejects escapes', () => {
    const directory = tempDir();
    expect(resolveInside(directory, '.env')).toBe(nodePath.join(directory, '.env'));
    expect(() => resolveInside(directory, '../escape.env')).toThrow(EnviumError);
    expect(() => resolveInside(directory, '/etc/passwd')).toThrow(/outside the project/);
  });

  it('writes atomically with a backup and owner-only permissions', () => {
    const directory = tempDir();
    const file = nodePath.join(directory, '.env');
    fs.writeFileSync(file, 'A=1\n');

    writeFileAtomic(file, 'A=2\n');
    expect(fs.readFileSync(file, 'utf8')).toBe('A=2\n');
    expect(fs.readFileSync(`${file}.bak`, 'utf8')).toBe('A=1\n');
    if (process.platform !== 'win32') {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(fs.statSync(`${file}.bak`).mode & 0o777).toBe(0o600);
    }
  });

  it('can skip the backup', () => {
    const directory = tempDir();
    const file = nodePath.join(directory, '.env');
    fs.writeFileSync(file, 'A=1\n');
    writeFileAtomic(file, 'A=2\n', { backup: false });
    expect(fs.existsSync(`${file}.bak`)).toBe(false);
  });

  it('refuses to write through symbolic links', () => {
    const directory = tempDir();
    const target = nodePath.join(directory, 'target.env');
    const link = nodePath.join(directory, '.env');
    fs.writeFileSync(target, 'A=1\n');
    fs.symlinkSync(target, link);

    expect(() => writeFileAtomic(link, 'A=2\n')).toThrow(/symbolic link/);
    expect(fs.readFileSync(target, 'utf8')).toBe('A=1\n');
  });

  it('reads bounded files', () => {
    const directory = tempDir();
    const file = nodePath.join(directory, '.env');
    fs.writeFileSync(file, 'A=1\n');

    expect(readFileLimited(file, 1024)).toBe('A=1\n');
    expect(readFileLimited(nodePath.join(directory, 'missing'), 1024)).toBeNull();
    expect(() => readFileLimited(file, 2)).toThrow(/maximum size/);
  });
});
