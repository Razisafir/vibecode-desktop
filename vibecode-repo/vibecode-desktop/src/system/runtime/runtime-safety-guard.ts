/**
 * runtime/runtime-safety-guard.ts — Guards against runtime hazards.
 * Monitors unhandled rejections, uncaught exceptions, and memory pressure.
 * Added in Phase 6.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class RuntimeSafetyGuard implements Service {
  readonly name = 'RuntimeSafetyGuard';
  readonly initPriority = InitPriority.Eager;

  private rejectionHandler: ((reason: unknown) => void) | null = null;
  private exceptionHandler: ((error: Error) => void) | null = null;

  async init(): Promise<void> {
    this.rejectionHandler = (reason: unknown) => {
      console.error('[SafetyGuard] Unhandled rejection:', reason);
      stateStore.addPerformanceMarker({
        name: 'safety-guard.unhandled-rejection',
        timestamp: Date.now(),
      });
    };

    this.exceptionHandler = (error: Error) => {
      console.error('[SafetyGuard] Uncaught exception:', error);
      stateStore.addPerformanceMarker({
        name: 'safety-guard.uncaught-exception',
        timestamp: Date.now(),
      });
    };

    process.on('unhandledRejection', this.rejectionHandler);
    process.on('uncaughtException', this.exceptionHandler);
  }

  checkMemoryUsage(): { heapUsedMb: number; rssMb: number; pressure: boolean } {
    const mem = process.memoryUsage();
    return {
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      rssMb: Math.round(mem.rss / 1024 / 1024),
      pressure: mem.heapUsed > 512 * 1024 * 1024,
    };
  }

  async dispose(): Promise<void> {
    if (this.rejectionHandler) {
      process.off('unhandledRejection', this.rejectionHandler);
    }
    if (this.exceptionHandler) {
      process.off('uncaughtException', this.exceptionHandler);
    }
    this.rejectionHandler = null;
    this.exceptionHandler = null;
  }
}
