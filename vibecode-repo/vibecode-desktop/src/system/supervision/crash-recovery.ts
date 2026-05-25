/**
 * supervision/crash-recovery.ts — Orchestrates recovery after a crash.
 */

import type { Service, BootConfig } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class CrashRecovery implements Service {
  readonly name = 'CrashRecovery';
  readonly initPriority = InitPriority.LazyReady;

  private config: BootConfig | null = null;

  async init(config?: BootConfig): Promise<void> {
    this.config = config ?? null;
    const lastCrash = stateStore.get('lastCrashTimestamp');
    if (lastCrash && Date.now() - lastCrash < 60_000) {
      console.warn('[CrashRecovery] Recent crash detected — entering safe recovery');
      stateStore.set('safeMode', true);
    }
  }

  markCrash(): void {
    stateStore.set('lastCrashTimestamp', Date.now());
  }

  async recover(): Promise<boolean> {
    try {
      // Attempt lightweight session restore
      stateStore.set('safeMode', false);
      return true;
    } catch {
      return false;
    }
  }

  async dispose(): Promise<void> {
    this.config = null;
  }
}
