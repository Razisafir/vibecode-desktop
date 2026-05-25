/**
 * observability/telemetry.ts — Telemetry collector with ring buffer and sampling.
 * Phase 7: ring buffer for bounded memory, configurable sampling rate.
 */

import type { Service, SamplingConfig } from '../kernel/types';
import { InitPriority } from '../kernel/types';
import { stateStore } from '../kernel/state';

export interface TelemetryEvent {
  name: string;
  timestamp: number;
  properties?: Record<string, unknown>;
}

export class TelemetryCollector implements Service {
  readonly name = 'TelemetryCollector';
  readonly initPriority = InitPriority.LazyIdle;

  private ringBuffer: TelemetryEvent[] = [];
  private sampling: SamplingConfig = {
    rate: 1.0,
    maxEventsPerSecond: 100,
    enableRingBuffer: true,
    ringBufferSize: 1024,
  };
  private eventsThisSecond = 0;
  private secondStart = Date.now();

  async init(): Promise<void> {
    this.ringBuffer = [];
  }

  configureSampling(config: Partial<SamplingConfig>): void {
    this.sampling = { ...this.sampling, ...config };
  }

  trackEvent(name: string, properties?: Record<string, unknown>): void {
    if (!this.shouldSample()) return;
    if (!this.allowRate()) return;

    const event: TelemetryEvent = { name, timestamp: Date.now(), properties };
    this.pushToRing(event);
  }

  private shouldSample(): boolean {
    return Math.random() <= this.sampling.rate;
  }

  private allowRate(): boolean {
    const now = Date.now();
    if (now - this.secondStart >= 1000) {
      this.eventsThisSecond = 0;
      this.secondStart = now;
    }
    return ++this.eventsThisSecond <= this.sampling.maxEventsPerSecond;
  }

  private pushToRing(event: TelemetryEvent): void {
    if (this.sampling.enableRingBuffer) {
      if (this.ringBuffer.length >= this.sampling.ringBufferSize) {
        this.ringBuffer.shift(); // Evict oldest
      }
    }
    this.ringBuffer.push(event);
  }

  getEvents(): ReadonlyArray<TelemetryEvent> {
    return this.ringBuffer;
  }

  flush(): TelemetryEvent[] {
    const events = [...this.ringBuffer];
    this.ringBuffer = [];
    return events;
  }

  async dispose(): Promise<void> {
    this.ringBuffer = [];
  }
}
