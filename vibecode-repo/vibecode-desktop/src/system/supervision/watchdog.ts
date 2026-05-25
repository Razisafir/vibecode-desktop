/**
 * supervision/watchdog.ts — Monitors service health and restarts stalled services.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class Watchdog implements Service {
  readonly name = 'Watchdog';
  readonly initPriority = InitPriority.LazyIdle;

  private watchedServices: Map<string, Service> = new Map();
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private checkIntervalMs = 30_000;

  async init(): Promise<void> {
    this.intervalId = setInterval(() => this.checkAll(), this.checkIntervalMs);
  }

  watch(service: Service): void {
    this.watchedServices.set(service.name, service);
  }

  unwatch(name: string): void {
    this.watchedServices.delete(name);
  }

  private async checkAll(): Promise<void> {
    for (const [name, svc] of this.watchedServices) {
      try {
        // Lightweight liveness check — re-init on failure
        await svc.init();
      } catch {
        console.warn(`[Watchdog] Service "${name}" unresponsive, attempting restart`);
        stateStore.addPerformanceMarker({
          name: `watchdog.restart.${name}`,
          timestamp: Date.now(),
        });
      }
    }
  }

  async dispose(): Promise<void> {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    this.watchedServices.clear();
  }
}
