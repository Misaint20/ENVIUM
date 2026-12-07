import * as fs from 'node:fs';
import * as os from 'node:os';
import * as nodePath from 'node:path';
import { performance } from 'node:perf_hooks';
import { createEnvium } from '../dist/index.js';

const directory = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'envium-bench-'));
const envPath = nodePath.join(directory, '.env');

function writeEnv(variableCount) {
  const lines = [];
  for (let index = 0; index < variableCount; index += 1) {
    lines.push(`BENCH_${index}=${index}`);
  }
  fs.writeFileSync(envPath, `${lines.join('\n')}\n`);
}

function measure(label, iterations, action) {
  const start = performance.now();
  for (let index = 0; index < iterations; index += 1) action(index);
  const elapsed = performance.now() - start;
  return { label, iterations, totalMs: Number(elapsed.toFixed(2)), perOpMs: Number((elapsed / iterations).toFixed(6)) };
}

const silent = { debug() {}, info() {}, warn() {}, error() {} };
const results = [];

for (const variableCount of [100, 1000, 10000]) {
  writeEnv(variableCount);

  let env;
  const init = measure(`init ${variableCount} vars`, 5, () => {
    env?.destroy();
    env = createEnvium({ path: envPath, watch: false, processEnv: 'none', logger: silent });
  });
  results.push(init);

  if (env) {
    const reads = measure('1M flat reads', 1_000_000, () => {
      void env.BENCH_0;
    });
    results.push(reads);
    env.destroy();
  }
}

const memoryMb = Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1));
fs.rmSync(directory, { recursive: true, force: true });

const report = {
  node: process.version,
  memoryMb,
  results,
  budgets: {
    init1000VarsMs: 50,
    readVsPlainObject: 3,
    tarballKb: 100,
  },
};

console.log(JSON.stringify(report, null, 2));

const writeEnvResult = results.find((entry) => entry.label === 'init 1000 vars');
if (!writeEnvResult || writeEnvResult.perOpMs > 50) {
  console.error('Benchmark exceeded the init budget for 1000 variables.');
  process.exitCode = 1;
}
