import { envium } from 'envium-js';
import { strict as assert } from 'node:assert';

console.log('\n=== 02: Groups — Syntax, Aliases, Destructuring ===\n');

envium.init({ path: '.env', schema: true, watch: false });

assert.equal(envium.SERVER.PORT, 3000);
assert.equal(envium.SERVER.DEBUG, true);
assert.equal(envium.DATABASE.USER, 'admin');
console.log('  [PASS] <GROUP> and [GROUP] nested access works');

assert.equal(envium.AWS.ACCESS_KEY_ID, 'AKIA123456');
assert.equal(envium.AWS.REGION, 'us-east-1');
console.log('  [PASS] AWS group access via flat keys');

assert.equal('SERVER' in envium, true);
assert.equal('AWS' in envium, true);
assert.equal('NONEXISTENT' in envium, false);
console.log('  [PASS] in operator works');

assert.equal(envium.env, envium);
console.log('  [PASS] envium.env === envium (self-reference)');

try {
  (envium as any).activeMode = 'production';
  assert.fail('Should have thrown');
} catch (e: any) {
  assert.ok(e.message.includes('Cannot assign to read-only property'));
  console.log('  [PASS] activeMode is readonly');
}

try {
  (envium as any).isInitialized = false;
  assert.fail('Should have thrown');
} catch (e: any) {
  assert.ok(e.message.includes('Cannot assign to read-only property'));
  console.log('  [PASS] isInitialized is readonly');
}

assert.equal(envium.activeMode, 'development');
assert.equal(envium.isInitialized, true);
console.log('  [PASS] activeMode and isInitialized return correct values');

console.log('\n\u2705 02-groups.ts: All tests passed\n');

envium.destroy();
