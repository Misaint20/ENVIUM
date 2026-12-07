import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DevStrategy } from '../../src/security/DevStrategy.js';
import * as fs from 'fs';
import * as nodePath from 'node:path';

vi.mock('fs');

describe('Development Hot Reloading Strategy', () => {
  let watchCallback: (eventType: string) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    watchCallback = vi.fn();
    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'watch').mockImplementation((_path: any, cb: any) => {
      watchCallback = cb;
      return { close: vi.fn() } as any;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should effortlessly setup watcher hooks bypassing mutability locks', () => {
    const strategy = new DevStrategy('mock-envium.env');
    const target: any = {};
    const data = { DEBUG: true };
    
    strategy.apply(target, data as any);
    
    // Validate mutable integration natively mapped efficiently!
    expect(target.DEBUG).toBe('true');
    target.DEBUG = 'false';
    expect(target.DEBUG).toBe('false');

    expect(fs.watch).toHaveBeenCalledWith(
      nodePath.dirname(nodePath.resolve('mock-envium.env')),
      expect.any(Function)
    );
  });

  it('should close the watcher and clean up on destroy', () => {
    const closeSpy = vi.fn();
    vi.spyOn(fs, 'watch').mockImplementation(() => ({ close: closeSpy } as any));

    const strategy = new DevStrategy('mock-envium.env');
    const target: any = {};
    const data = { DEBUG: true };

    strategy.apply(target, data as any);
    expect(closeSpy).not.toHaveBeenCalled();

    strategy.destroy();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('should not throw if destroy is called before apply', () => {
    const strategy = new DevStrategy('mock-envium.env');
    expect(() => strategy.destroy()).not.toThrow();
  });

  it('should debounce multiple rapid file change events into a single reload', () => {
    const strategy = new DevStrategy('mock-envium.env');
    const target: any = {};
    const data = { PORT: 3000 };

    vi.spyOn(fs, 'readFileSync').mockReturnValue('PORT=8080');

    const reloadSpy = vi.fn();
    strategy.on('reload', reloadSpy);

    strategy.apply(target, data as any);

    // Simulate three rapid file change events
    watchCallback('change');
    watchCallback('change');
    watchCallback('change');

    // Should not have emitted yet (debounce pending)
    expect(reloadSpy).not.toHaveBeenCalled();

    // Advance time by 50ms — still within debounce window
    vi.advanceTimersByTime(50);
    expect(reloadSpy).not.toHaveBeenCalled();

    // Advance another 60ms to surpass the 100ms debounce
    vi.advanceTimersByTime(60);

    // Should have fired exactly once
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('should reload on rename events produced by atomic saves', () => {
    const strategy = new DevStrategy('mock-envium.env');
    const target: any = {};
    const data = { PORT: 3000 };

    vi.spyOn(fs, 'readFileSync').mockReturnValue('PORT=8080');
    const reloadSpy = vi.fn();
    strategy.on('reload', reloadSpy);

    strategy.apply(target, data as any);

    watchCallback('rename');
    vi.advanceTimersByTime(200);

    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('should ignore unrelated directory entries', () => {
    const strategy = new DevStrategy('mock-envium.env');
    const target: any = {};
    const data = { PORT: 3000 };

    const reloadSpy = vi.fn();
    strategy.on('reload', reloadSpy);

    strategy.apply(target, data as any);

    watchCallback('change', 'other-file.env');
    vi.advanceTimersByTime(200);

    expect(reloadSpy).not.toHaveBeenCalled();
  });
});
