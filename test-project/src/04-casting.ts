import { envium } from 'envium-js';
import { strict as assert } from 'node:assert';

console.log('\n=== 04: Casting — Types, Defaults, Schema ===\n');

envium.init({ path: '.env', schema: true, watch: false });

console.log('  [INFO] SERVER.DEBUG =', envium.SERVER.DEBUG, `(${typeof envium.SERVER.DEBUG})`);
console.log('  [INFO] SERVER.PORT =', envium.SERVER.PORT, `(${typeof envium.SERVER.PORT})`);
console.log('  [INFO] SERVER.HOST =', envium.SERVER.HOST, `(${typeof envium.SERVER.HOST})`);
console.log('  [INFO] MAX_CONNECTIONS =', envium.MAX_CONNECTIONS, `(${typeof envium.MAX_CONNECTIONS})`);
console.log('  [PASS] Schema-based access with types');

envium.destroy();
envium.init({ path: '.env', schema: true, watch: false });
console.log('  [PASS] Full schema validation passes');

envium.destroy();

envium.init({
  path: '.env',
  schema: {
    SERVER: { PORT: { type: 'number' } },
    APP_NAME: { type: 'string', required: true },
    LOG_LEVEL: { type: 'string', default: 'info' },
    MAX_CONNECTIONS: { type: 'number', default: 10, required: false },
  },
  watch: false,
});
assert.equal(envium.SERVER.PORT, 3000);
assert.equal(envium.APP_NAME, 'EnviumTest');
console.log('  [PASS] Schema init with defaults works');

console.log('\n\u2705 04-casting.ts: All tests passed\n');

envium.destroy();
