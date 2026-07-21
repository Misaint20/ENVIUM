/**
 * 07-multi-env.ts — Multi-Environment File Loading.
 *
 * Tests:
 *   - Auto-detect .env.local (dev mode) overrides base .env
 *   - Auto-detect .env.production (prod mode) overrides base .env
 *   - Custom envFiles array with order precedence
 *   - Empty envFiles[] skips additional files
 *   - Groups merge correctly with additional files
 *   - Schema validation works with merged data
 *   - autoGroup + merged data
 *   - Missing files don't crash
 *   - Cleanup via destroy()
 */

import { envium } from 'envium-js';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import * as os from 'node:os';

console.log('\n=== 07: Multi-Env — .env.local, .env.production, envFiles ===\n');

const tmpDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-test-multienv-'));
const envPath = nodePath.join(tmpDir, '.env');
const localPath = nodePath.join(tmpDir, '.env.local');
const prodPath = nodePath.join(tmpDir, '.env.production');
const customPath = nodePath.join(tmpDir, '.env.custom');

function write(file: string, content: string) {
  fs.writeFileSync(file, content, 'utf8');
}

function finalize() {
  envium.destroy();
  // Clean test env vars from process.env
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('MULTIENV_') || key.startsWith('MYAPP_')) {
      delete process.env[key];
    }
  }
}

function cleanup() {
  finalize();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// ──────────────────────────────────────────────
//  1. Auto-detect .env.local (dev mode)
// ──────────────────────────────────────────────
write(envPath, 'MULTIENV_PORT=3000\nMULTIENV_HOST=localhost');
write(localPath, 'MULTIENV_PORT=4000\nMULTIENV_EXTRA=custom');

envium.init({ path: envPath, watch: false });

assert.equal(envium.MULTIENV_PORT, 4000, '.env.local should override MULTIENV_PORT');
assert.equal(envium.MULTIENV_HOST, 'localhost', '.env.base value should be preserved');
assert.equal(envium.MULTIENV_EXTRA, 'custom', 'New key from .env.local should be added');
console.log('  [PASS] .env.local overrides base .env in dev mode');

finalize();

// ──────────────────────────────────────────────
//  2. Without .env.local (no crash)
// ──────────────────────────────────────────────
fs.rmSync(localPath);
write(envPath, 'MULTIENV_PORT=3000');

envium.init({ path: envPath, watch: false });

assert.equal(envium.MULTIENV_PORT, 3000, 'Should use base value when .env.local is missing');
console.log('  [PASS] Missing .env.local does not crash');

finalize();

// ──────────────────────────────────────────────
//  3. Auto-detect .env.production (prod mode)
// ──────────────────────────────────────────────
write(envPath, 'MULTIENV_PORT=3000\nMULTIENV_HOST=localhost');
write(prodPath, 'MULTIENV_HOST=prod.example.com\nMULTIENV_API_KEY=sk-prod');

envium.init({ path: envPath, mode: 'production', watch: false });

assert.equal(envium.MULTIENV_HOST, 'prod.example.com', '.env.production should override HOST');
assert.equal(envium.MULTIENV_PORT, 3000, 'Base value should be preserved');
assert.equal(envium.MULTIENV_API_KEY, 'sk-prod', 'New key from .env.production should be added');
console.log('  [PASS] .env.production overrides base .env in prod mode');

finalize();

// ──────────────────────────────────────────────
//  4. Custom envFiles array (replaces auto-detect)
// ──────────────────────────────────────────────
write(envPath, 'MULTIENV_KEY=base');
write(localPath, 'MULTIENV_KEY=should-not-load');  // exists but NOT loaded
write(customPath, 'MULTIENV_KEY=custom');

envium.init({ path: envPath, envFiles: ['.env.custom'], watch: false });

assert.equal(envium.MULTIENV_KEY, 'custom', 'Custom envFiles should replace auto-detect');
console.log('  [PASS] Custom envFiles replaces auto-detect');

finalize();

// ──────────────────────────────────────────────
//  5. Multiple custom files (order precedence)
// ──────────────────────────────────────────────
write(envPath, 'MULTIENV_KEY=base');
write(customPath, 'MULTIENV_KEY=first');
const secondPath = nodePath.join(tmpDir, '.env.second');
write(secondPath, 'MULTIENV_KEY=second');

envium.init({ path: envPath, envFiles: ['.env.custom', '.env.second'], watch: false });

assert.equal(envium.MULTIENV_KEY, 'second', 'Later files should override earlier ones');
console.log('  [PASS] Multiple envFiles: last file wins');

finalize();

// ──────────────────────────────────────────────
//  6. Empty array skips additional files
// ──────────────────────────────────────────────
write(envPath, 'MULTIENV_KEY=base');
write(localPath, 'MULTIENV_KEY=should-not-load');

envium.init({ path: envPath, envFiles: [], watch: false });

assert.equal(envium.MULTIENV_KEY, 'base', 'Empty envFiles should skip additional files');
console.log('  [PASS] Empty envFiles[] skips additional files');

finalize();

// ──────────────────────────────────────────────
//  7. Merge with groups
// ──────────────────────────────────────────────
write(envPath, '<MYAPP>\nMULTIENV_PORT=3000\nMULTIENV_DEBUG=true\n</MYAPP>');
write(localPath, '<MYAPP>\nMULTIENV_PORT=8080\n</MYAPP>');

envium.init({ path: envPath, watch: false });

assert.equal(envium.MYAPP.MULTIENV_PORT, 8080, 'Grouped PORT should be overridden');
assert.equal(envium.MYAPP.MULTIENV_DEBUG, true, 'Grouped DEBUG should be preserved');
console.log('  [PASS] Groups merge correctly with .env.local');

finalize();

// ──────────────────────────────────────────────
//  8. Schema validation with merged data
// ──────────────────────────────────────────────
for (const key of Object.keys(process.env)) {
  if (key.startsWith('MYAPP_')) delete process.env[key];
}

write(envPath, 'MYAPP_MULTIENV_PORT=3000\nMYAPP_MULTIENV_DEBUG=true');
write(localPath, 'MYAPP_MULTIENV_PORT=8080');

envium.init({
  path: envPath,
  watch: false,
  schema: {
    MYAPP: {
      MULTIENV_PORT: { type: 'number', required: true },
      MULTIENV_DEBUG: { type: 'boolean' },
    },
  },
});

assert.equal(envium.MYAPP.MULTIENV_PORT, 8080, 'Merged value should pass schema validation');
assert.equal(envium.MYAPP.MULTIENV_DEBUG, true, 'Base value should be preserved');
console.log('  [PASS] Schema validation works with merged multi-env data');

finalize();

// ──────────────────────────────────────────────
//  9. Schema validation fails on missing required field
// ──────────────────────────────────────────────
write(envPath, 'MYAPP_MULTIENV_PORT=3000');

try {
  envium.init({
    path: envPath,
    watch: false,
    schema: {
      MYAPP: {
        MULTIENV_PORT: { type: 'number', required: true },
        MYAPP_REQUIRED_DB_HOST: { type: 'string', required: true },
      },
    },
  });
  assert.fail('Should have thrown on missing required field');
} catch (e: any) {
  assert.ok(e.message.includes('Schema validation failed'), 'Should fail with schema error');
  console.log('  [PASS] Missing required field fails validation');
}

finalize();

// ──────────────────────────────────────────────
//  10. empty base .env with .env.local
// ──────────────────────────────────────────────
write(envPath, '');
write(localPath, 'MULTIENV_PORT=3000');

envium.init({ path: envPath, watch: false });

assert.equal(envium.MULTIENV_PORT, 3000, 'Should work with empty base .env');
console.log('  [PASS] Empty base .env + .env.local works');

finalize();

// ──────────────────────────────────────────────
//  11. Cleanup
// ──────────────────────────────────────────────
cleanup();
console.log('  [PASS] Temp files cleaned up');

console.log('\n✅ 07-multi-env.ts: All tests passed\n');
