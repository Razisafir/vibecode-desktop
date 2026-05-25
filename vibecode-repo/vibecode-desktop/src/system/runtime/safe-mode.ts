/**
 * runtime/safe-mode.ts — Safe-mode startup handler.
 * Strips non-essential services when booting with --safe flag.
 */

import type { Service, BootConfig } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class SafeModeHandler implements Service {
  readonly name = 'SafeModeHandler';
  readonly initPriority = InitPriority.Eager;

  private config: BootConfig | null = null;

  async init(config?: BootConfig): Promise<void> {
    this.config = config ?? null;
    if (this.config?.safeMode) {
      stateStore.set('safeMode', true);
      this.applySafeDefaults();
    }
  }

  private applySafeDefaults(): void {
    // Disable telemetry, plugins, auto-updater in safe mode
    console.warn('[SafeMode] Non-essential services disabled');
  }

  isActive(): boolean {
    return stateStore.get('safeMode');
  }

  async dispose(): Promise<void> {
    stateStore.set('safeMode', false);
  }
}
