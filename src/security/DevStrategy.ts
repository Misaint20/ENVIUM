import * as fs from 'node:fs';
import { EventEmitter } from 'events';
import { IStrategy } from './Strategy';
import { EnvData } from '../types';
import { Injector } from '../core/Injector';
import { Parser } from '../core/Parser';

export class DevStrategy extends EventEmitter implements IStrategy {
  private envPath: string;
  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly DEBOUNCE_MS = 100;

  constructor(envPath: string = '.env') {
    super();
    this.envPath = envPath;
  }

  apply(target: NodeJS.ProcessEnv, data: EnvData): void {
    Injector.inject(target, data, {
      writable: true,
      configurable: true,
    });

    this.setupWatcher(target);
  }

  private setupWatcher(target: NodeJS.ProcessEnv): void {
    if (!fs.existsSync(this.envPath)) {
      return;
    }

    this.watcher = fs.watch(this.envPath, (eventType) => {
      if (eventType !== 'change') return;

      if (this.debounceTimer !== null) {
        clearTimeout(this.debounceTimer);
      }

      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;

        try {
          const content = fs.readFileSync(this.envPath, 'utf8');
          const parseResult = Parser.parse(content);

          // Reload handler in initialize() does full merge + validate + inject
          this.emit('reload', parseResult.data);
        } catch (error) {
          console.error('[Envium] Error reloading .env file', error);
        }
      }, DevStrategy.DEBOUNCE_MS);
    });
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
    this.removeAllListeners();
  }
}
