/**
 * supervision/auto-updater.ts — Handles application auto-update flow.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class AutoUpdater implements Service {
  readonly name = 'AutoUpdater';
  readonly initPriority = InitPriority.LazyIdle;

  private updateAvailable = false;
  private currentVersion = '0.0.0';

  async init(): Promise<void> {
    if (stateStore.get('safeMode')) {
      console.warn('[AutoUpdater] Disabled in safe mode');
      return;
    }
    this.currentVersion = '0.1.0';
  }

  async checkForUpdate(): Promise<{ available: boolean; version?: string }> {
    // Stub: would integrate with electron-updater
    return { available: this.updateAvailable };
  }

  async downloadUpdate(): Promise<void> {
    console.log('[AutoUpdater] Download stub');
  }

  async installUpdate(): Promise<void> {
    console.log('[AutoUpdater] Install stub');
  }

  async dispose(): Promise<void> {
    this.updateAvailable = false;
  }
}
