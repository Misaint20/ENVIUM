import { run } from './cli/run.js';

const invokedDirectly =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (invokedDirectly) {
  void run(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      process.stderr.write(`[Envium] ${(error as Error).message}\n`);
      process.exitCode = 1;
    });
}

export { run } from './cli/run.js';
