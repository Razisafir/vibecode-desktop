/**
 * observability/failure-map.ts — Tracks failure patterns with WeakRef
 * to avoid pinning transient objects in memory.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export interface FailureEntry {
  key: string;
  message: string;
  count: number;
  lastSeen: number;
  ref?: WeakRef<object>;
}

export class FailureMap implements Service {
  readonly name = 'FailureMap';
  readonly initPriority = InitPriority.LazyReady;

  private failures: Map<string, FailureEntry> = new Map();

  async init(): Promise<void> {
    this.failures.clear();
  }

  record(key: string, message: string, context?: object): void {
    const existing = this.failures.get(key);
    if (existing) {
      existing.count++;
      existing.lastSeen = Date.now();
      if (context) existing.ref = new WeakRef(context);
    } else {
      this.failures.set(key, {
        key,
        message,
        count: 1,
        lastSeen: Date.now(),
        ref: context ? new WeakRef(context) : undefined,
      });
    }
  }

  get(key: string): FailureEntry | undefined {
    return this.failures.get(key);
  }

  getAll(): FailureEntry[] {
    return [...this.failures.values()];
  }

  /** Prune entries whose WeakRef has been collected. */
  prune(): void {
    for (const [key, entry] of this.failures) {
      if (entry.ref && !entry.ref.deref()) {
        this.failures.delete(key);
      }
    }
  }

  async dispose(): Promise<void> {
    this.failures.clear();
  }
}
