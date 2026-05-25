/**
 * observability/status-provider.ts — Aggregates system status, startup timeline,
 * and IPC batching for efficient renderer communication.
 */

import type { Service, IPCBatch, PerformanceMarker } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export class StatusProvider implements Service {
  readonly name = 'StatusProvider';
  readonly initPriority = InitPriority.LazyReady;

  private ipcBatches: Map<string, IPCBatch> = new Map();
  private batchFlushIntervalMs = 16; // ~60fps

  async init(): Promise<void> {
    this.ipcBatches.clear();
  }

  getStartupTimeline(): PerformanceMarker[] {
    return [...stateStore.get('performanceMarkers')];
  }

  getSystemStatus(): Record<string, unknown> {
    return {
      booted: stateStore.get('booted'),
      safeMode: stateStore.get('safeMode'),
      devMode: stateStore.get('devMode'),
      activeWindowCount: stateStore.get('activeWindowCount'),
      pluginCount: Object.keys(stateStore.get('pluginStates')).length,
    };
  }

  /** Enqueue a message for batched IPC delivery. */
  enqueueIPC(channel: string, message: unknown): void {
    const existing = this.ipcBatches.get(channel);
    if (existing) {
      existing.messages.push(message);
    } else {
      this.ipcBatches.set(channel, {
        channel,
        messages: [message],
        flushIntervalMs: this.batchFlushIntervalMs,
      });
    }
  }

  /** Flush all pending IPC batches and return them. */
  flushBatches(): IPCBatch[] {
    const batches = [...this.ipcBatches.values()];
    this.ipcBatches.clear();
    return batches;
  }

  async dispose(): Promise<void> {
    this.flushBatches();
  }
}
