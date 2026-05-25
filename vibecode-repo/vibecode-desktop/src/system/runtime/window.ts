/**
 * runtime/window.ts — Browser window lifecycle management.
 */

import type { Service, BootConfig } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class WindowManager implements Service {
  readonly name = 'WindowManager';
  readonly initPriority = InitPriority.LazyWindow;

  private windows: Map<string, unknown> = new Map();

  async init(): Promise<void> {
    stateStore.set('activeWindowCount', 0);
  }

  createWindow(id: string, options: Record<string, unknown>): void {
    this.windows.set(id, options);
    stateStore.set('activeWindowCount', this.windows.size);
  }

  closeWindow(id: string): void {
    this.windows.delete(id);
    stateStore.set('activeWindowCount', this.windows.size);
  }

  getWindow(id: string): unknown {
    return this.windows.get(id);
  }

  getAllWindowIds(): string[] {
    return [...this.windows.keys()];
  }

  async dispose(): Promise<void> {
    this.windows.clear();
    stateStore.set('activeWindowCount', 0);
  }
}
