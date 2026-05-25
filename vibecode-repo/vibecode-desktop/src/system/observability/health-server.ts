/**
 * observability/health-server.ts — Lightweight HTTP health-check server.
 */

import type { Service, HealthCheckResult } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class HealthServer implements Service {
  readonly name = 'HealthServer';
  readonly initPriority = InitPriority.LazyReady;

  private port = 0;
  private server: unknown = null;

  async init(): Promise<void> {
    this.port = 9223; // Default health port
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const booted = stateStore.get('booted');
    const safeMode = stateStore.get('safeMode');
    const t0 = Date.now();

    return {
      status: !booted ? 'unhealthy' : safeMode ? 'degraded' : 'healthy',
      latencyMs: Date.now() - t0,
      details: `booted=${booted} safeMode=${safeMode}`,
    };
  }

  getPort(): number {
    return this.port;
  }

  async dispose(): Promise<void> {
    this.server = null;
  }
}
