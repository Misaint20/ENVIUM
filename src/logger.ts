import type { EnviumLogger } from './types/index.js';

const PREFIX = '[Envium]';

function format(args: unknown[]): unknown[] {
  return args.length === 1 ? [`${PREFIX} ${String(args[0])}`] : [`${PREFIX}`, ...args];
}

/** Logger that discards every message. Used in production by default. */
export const silentLogger: EnviumLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/**
 * Creates a logger backed by the global console. Envium never formats
 * environment values into log messages, so this is safe to enable.
 */
export function createConsoleLogger(options: { silent?: boolean } = {}): EnviumLogger {
  if (options.silent) return silentLogger;

  return {
    debug: (...args: unknown[]) => console.debug(...format(args)),
    info: (...args: unknown[]) => console.info(...format(args)),
    warn: (...args: unknown[]) => console.warn(...format(args)),
    error: (...args: unknown[]) => console.error(...format(args)),
  };
}

/** Wraps a partial logger, falling back to a silent implementation. */
export function resolveLogger(logger?: Partial<EnviumLogger>): EnviumLogger {
  if (!logger) return silentLogger;
  return {
    debug: logger.debug ?? silentLogger.debug,
    info: logger.info ?? silentLogger.info,
    warn: logger.warn ?? silentLogger.warn,
    error: logger.error ?? silentLogger.error,
  };
}
