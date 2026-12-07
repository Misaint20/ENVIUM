import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);

const cjs = require('../dist/index.cjs');
assert.equal(typeof cjs.createEnvium, 'function', 'CJS createEnvium export');
assert.equal(typeof cjs.envium?.init, 'function', 'CJS singleton init');

const esm = await import('../dist/index.js');
assert.equal(typeof esm.createEnvium, 'function', 'ESM createEnvium export');
assert.equal(typeof esm.envium?.init, 'function', 'ESM singleton init');

const version = execFileSync(process.execPath, ['dist/cli.cjs', '--version'], {
  encoding: 'utf8',
}).trim();
assert.match(version, /^\d+\.\d+\.\d+$/, 'CLI --version output');

console.log(`smoke ok: CJS, ESM and CLI (v${version})`);
