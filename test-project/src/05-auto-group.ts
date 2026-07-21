import { envium, autoGroupEnvData, serializeEnv, serializeFlatEnv } from 'envium-js';
import { strict as assert } from 'node:assert';

console.log('\n=== 05: Auto-Group — Grouping, Serialization, Flatten ===\n');

const flatData = {
  NODE_ENV: 'development',
  AWS_ACCESS_KEY_ID: 'AKIA123',
  AWS_SECRET_KEY: 'secret123',
  AWS_REGION: 'us-east-1',
  SENTRY_DSN: 'https://sentry.io',
  SENTRY_ENV: 'dev',
  DATABASE_URL: 'postgres://localhost',
};

const grouped = autoGroupEnvData(flatData, 2);

assert.equal(typeof grouped.AWS, 'object');
assert.equal(grouped.AWS.ACCESS_KEY_ID, 'AKIA123');
assert.equal(grouped.AWS.SECRET_KEY, 'secret123');
assert.equal(grouped.AWS.REGION, 'us-east-1');
console.log('  [PASS] autoGroupEnvData: AWS keys grouped (prefix: AWS_)');

assert.equal(typeof grouped.SENTRY, 'object');
assert.equal(grouped.SENTRY.DSN, 'https://sentry.io');
assert.equal(grouped.SENTRY.ENV, 'dev');
console.log('  [PASS] autoGroupEnvData: SENTRY keys grouped');

assert.equal(grouped.NODE_ENV, 'development');
console.log('  [PASS] autoGroupEnvData: keys without prefix stay flat');

assert.equal(grouped.DATABASE_URL, 'postgres://localhost');
console.log('  [PASS] autoGroupEnvData: single-key prefix stays flat (below min group size)');

const serialized = serializeEnv(grouped);
assert.ok(serialized.includes('<AWS>'));
assert.ok(serialized.includes('</AWS>'));
assert.ok(serialized.includes('ACCESS_KEY_ID=AKIA123'));
assert.ok(serialized.includes('NODE_ENV=development'));
assert.ok(serialized.endsWith('\n'));
console.log('  [PASS] serializeEnv: generates <GROUP>/</GROUP> syntax');

const nestedData = {
  PORT: 3000,
  SERVER: { PORT: 8080, DEBUG: true, DATABASE: { USER: 'admin' } },
  AWS: { ACCESS_KEY_ID: 'AKIA', REGION: 'us-east-1' },
};

const flatSerialized = serializeFlatEnv(nestedData);
assert.ok(flatSerialized.includes('PORT=3000'));
assert.ok(flatSerialized.includes('SERVER_PORT=8080'));
assert.ok(flatSerialized.includes('SERVER_DEBUG=true'));
assert.ok(flatSerialized.includes('SERVER_DATABASE_USER=admin'));
assert.ok(flatSerialized.includes('AWS_ACCESS_KEY_ID=AKIA'));
assert.ok(flatSerialized.includes('AWS_REGION=us-east-1'));
console.log('  [PASS] serializeFlatEnv: nested -> flat KEY=VALUE format');

// Schema-less init first to avoid process.env residue from schema-based init
envium.init({ path: '.env', schema: false, watch: false });
assert.equal(envium.APP_NAME, 'EnviumTest');
console.log('  [INFO] SERVER.PORT (schema-less):', envium.SERVER.PORT, `(${typeof envium.SERVER.PORT})`);
console.log('  [PASS] Schema-less init works');
envium.destroy();

// Schema-based init for type casting test
envium.init({ path: '.env', schema: true, watch: false });
assert.equal(envium.SERVER.PORT, 3000);
assert.equal(envium.SERVER.DEBUG, true);
console.log('  [PASS] Schema-based init works (values are cast)');
envium.destroy();

console.log('\n\u2705 05-auto-group.ts: All tests passed\n');
