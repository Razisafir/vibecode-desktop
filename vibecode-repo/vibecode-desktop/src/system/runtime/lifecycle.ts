/**
 * runtime/lifecycle.ts — Phased startup orchestration.
 * Implements eager → lazy-window → lazy-ready → lazy-idle init phases.
 */

import type { Service, BootConfig } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class LifecycleManager implements Service {
  readonly name = 'LifecycleManager';
  readonly initPriority = InitPriority.Eager;

  private services: Service[] = [];
  private config: BootConfig | null = null;

  register(service: Service): void {
    this.services.push(service);
  }

  async init(config: BootConfig): Promise<void> {
    this.config = config;
    stateStore.set('booted', false);

    await this.runPhase(InitPriority.Eager, 'Eager');
    await this.runPhase(InitPriority.LazyWindow, 'Lazy-Window');

    stateStore.set('booted', true);
    stateStore.addPerformanceMarker({
      name: 'lifecycle.window-ready',
      timestamp: Date.now(),
    });

    // Deferred phases scheduled after event-loop yield
    setImmediate(() => this.runPhase(InitPriority.LazyReady, 'Lazy-Ready'));
    setTimeout(() => this.runPhase(InitPriority.LazyIdle, 'Lazy-Idle'), 5000);
  }

  private async runPhase(priority: InitPriority, label: string): Promise<void> {
    const phase = this.services.filter((s) => s.initPriority === priority);
    const t0 = Date.now();
    await Promise.all(phase.map((s) => s.init()));
    stateStore.addPerformanceMarker({
      name: `lifecycle.phase.${label}`,
      timestamp: t0,
      duration: Date.now() - t0,
    });
  }

  async dispose(): Promise<void> {
    const reverse = [...this.services].reverse();
    for (const svc of reverse) {
      await svc.dispose().catch(() => {});
    }
    stateStore.set('booted', false);
  }
}
