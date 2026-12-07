import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { EnviumSecurityError } from '../errors.js';

/** Resolves `target` under `root`, rejecting path traversal outside the project. */
export function resolveInside(root: string, target: string): string {
  const resolvedRoot = nodePath.resolve(root);
  const resolved = nodePath.resolve(resolvedRoot, target);
  const relative = nodePath.relative(resolvedRoot, resolved);

  if (relative.startsWith('..') || nodePath.isAbsolute(relative)) {
    throw new EnviumSecurityError(
      `Refusing to write outside the project directory: ${target}`,
      'ENVIUM_CLI_PATH_ESCAPE'
    );
  }

  return resolved;
}

function assertNotSymlink(filePath: string): void {
  try {
    if (fs.lstatSync(filePath).isSymbolicLink()) {
      throw new EnviumSecurityError(
        `Refusing to write through a symbolic link: ${nodePath.basename(filePath)}`,
        'ENVIUM_CLI_PATH_ESCAPE'
      );
    }
  } catch (error) {
    if (error instanceof EnviumSecurityError) throw error;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

export interface AtomicWriteOptions {
  /** Create a `.bak` copy before replacing an existing file. Defaults to true. */
  backup?: boolean;
  /** File mode. Defaults to 0o600 (owner read/write only). */
  mode?: number;
}

/**
 * Writes atomically: a temporary file in the same directory is fsynced and
 * renamed over the destination, so a crash never leaves a truncated `.env`.
 */
export function writeFileAtomic(filePath: string, content: string, options: AtomicWriteOptions = {}): void {
  assertNotSymlink(filePath);

  const directory = nodePath.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });

  if (options.backup !== false && fs.existsSync(filePath)) {
    const backupPath = `${filePath}.bak`;
    assertNotSymlink(backupPath);
    fs.copyFileSync(filePath, backupPath);
    fs.chmodSync(backupPath, options.mode ?? 0o600);
  }

  const temporary = nodePath.join(
    directory,
    `.${nodePath.basename(filePath)}.${process.pid}.${Date.now()}.tmp`
  );

  const descriptor = fs.openSync(temporary, 'w', options.mode ?? 0o600);
  try {
    fs.writeFileSync(descriptor, content, 'utf8');
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }

  fs.renameSync(temporary, filePath);
}

/** Reads a file, enforcing the same byte budget used by the parser. */
export function readFileLimited(filePath: string, maxBytes: number): string | null {
  if (!fs.existsSync(filePath)) return null;

  const stats = fs.statSync(filePath);
  if (stats.size > maxBytes) {
    throw new EnviumSecurityError(
      `File exceeds the maximum size of ${maxBytes} bytes.`,
      'ENVIUM_PARSE_LIMIT_EXCEEDED'
    );
  }

  return fs.readFileSync(filePath, 'utf8');
}
