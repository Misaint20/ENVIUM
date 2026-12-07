import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { EventEmitter } from 'node:events';
import type { EnvData, EnviumLogger, IStrategy, ParseLimits } from '../types/index.js';
import { Injector } from '../core/Injector.js';
import { Parser } from '../core/Parser.js';
import { silentLogger } from '../logger.js';

export interface DevStrategyOptions {
  logger?: EnviumLogger;
  limits?: Partial<ParseLimits>;
  onDuplicate?: 'error' | 'warn' | 'last';
  /** When false, parsed values are not copied into process.env. */
  injectProcessEnv?: boolean;
  /** When false, no file watcher is created. */
  watch?: boolean;
}

/**
 * Development strategy: mutable values plus hot reload. The watcher follows the
 * parent directory so editors that save via rename still trigger reloads.
 */
export class DevStrategy extends EventEmitter implements IStrategy {
  readonly canMutate = true;

  private readonly envPath: string;
  private readonly logger: EnviumLogger;
  private readonly limits: Partial<ParseLimits> | undefined;
  private readonly onDuplicate: 'error' | 'warn' | 'last' | undefined;
  private readonly injectProcessEnv: boolean;
  private readonly shouldWatch: boolean;

  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private watcherStarted = false;
  private static readonly DEBOUNCE_MS = 100;

  constructor(envPath: string = '.env', options: DevStrategyOptions = {}) {
    super();
    this.envPath = envPath;
    this.logger = options.logger ?? silentLogger;
    this.limits = options.limits;
    this.onDuplicate = options.onDuplicate;
    this.injectProcessEnv = options.injectProcessEnv ?? true;
    this.shouldWatch = options.watch ?? true;
  }

  apply(target: NodeJS.ProcessEnv, data: EnvData): void {
    if (this.injectProcessEnv) {
      Injector.inject(target, data, { writable: true, configurable: true });
    }

    this.setupWatcher();
  }

  private setupWatcher(): void {
    if (!this.shouldWatch || this.watcherStarted) return;
    if (!fs.existsSync(this.envPath)) return;

    this.watcherStarted = true;

    const directory = nodePath.dirname(nodePath.resolve(this.envPath));
    const fileName = nodePath.basename(this.envPath);

    try {
      this.watcher = fs.watch(directory, (eventType, changed) => {
        if (eventType !== 'change' && eventType !== 'rename') return;
        if (changed !== null && changed !== undefined && changed.toString() !== fileName) return;

        if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);

        this.debounceTimer = setTimeout(() => {
          this.debounceTimer = null;

          try {
            const content = fs.readFileSync(this.envPath, 'utf8');
            const parseOptions = {
              ...(this.limits === undefined ? {} : { limits: this.limits }),
              ...(this.onDuplicate === undefined ? {} : { onDuplicate: this.onDuplicate }),
              logger: this.logger,
              source: this.envPath,
            };
            const parseResult = Parser.parse(content, parseOptions);
            this.emit('reload', parseResult.data);
          } catch (error) {
            this.logger.error('Error reloading .env file:', (error as Error).message);
          }
        }, DevStrategy.DEBOUNCE_MS);

        // Do not keep the event loop alive just for the debounce timer.
        this.debounceTimer.unref?.();
      });

      this.watcher.on?.('error', (error) => {
        this.logger.error('Env watcher error:', (error as Error).message);
      });
      this.watcher.unref?.();
    } catch (error) {
      this.logger.warn('Could not watch .env file:', (error as Error).message);
    }
  }

  destroy(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    this.watcherStarted = false;
    this.removeAllListeners();
  }
}
