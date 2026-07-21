import { envium, env, init } from 'envium-js';
import { strict as assert } from 'node:assert';

console.log('\n=== 01: Basics — Init + Access ===\n');

assert.equal(envium.isInitialized, false, 'Should be uninitialized before init()');
assert.equal(envium.activeMode, 'development', 'Default mode is development');
console.log('  [PASS] Pre-init state is correct');

envium.init({ path: '.env', schema: true, watch: false });
assert.equal(envium.isInitialized, true, 'Should be initialized after init()');
assert.equal(envium.activeMode, 'development', 'Mode auto-detected from .env NODE_ENV');
console.log('  [PASS] envium.init() completed');

assert.equal(envium.APP_NAME, 'EnviumTest');
console.log('  [PASS] Root string access: APP_NAME');

assert.equal(envium.SERVER.PORT, 3000);
assert.equal(envium.SERVER.DEBUG, true);
assert.equal(envium.SERVER.HOST, 'localhost');
console.log('  [PASS] Group access: SERVER.PORT, SERVER.DEBUG, SERVER.HOST');

assert.equal(envium.DATABASE.USER, 'admin');
assert.equal(envium.DATABASE.PASSWORD, 'secret123');
console.log('  [PASS] Group access: DATABASE.USER, DATABASE.PASSWORD');

assert.equal(envium.AWS.ACCESS_KEY_ID, 'AKIA123456');
assert.equal(envium.AWS.REGION, 'us-east-1');
console.log('  [PASS] Group access: AWS flat keys');

assert.equal(envium.LOG_LEVEL, 'debug');
assert.equal(envium.MAX_CONNECTIONS, 50);
console.log('  [PASS] Root flat keys after groups parsed correctly');

assert.equal(env.APP_NAME, 'EnviumTest');
assert.equal(env.activeMode, 'development');
console.log('  [PASS] Backward-compat `env` alias works');

init({ path: '.env', schema: true, watch: false });
assert.equal(envium.isInitialized, true);
console.log('  [PASS] Standalone init() is a no-op after first init');

assert.equal(typeof envium.SERVER, 'object');
assert.equal(envium.SERVER.PORT, 3000);
console.log('  [PASS] Group object preserved (process.env.SERVER does not kill group)');

console.log('\n\u2705 01-basics.ts: All tests passed\n');

envium.destroy();
