/**
 * observability/audit-log.ts — Append-only audit log with batched writes.
 */

import type { Service, AuditLogEntry, FsProvider, LoggerProvider } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export class AuditLog implements Service {
  readonly name = 'AuditLog';
  readonly initPriority = InitPriority.LazyReady;

  private fs: FsProvider | null = null;
  private logger: LoggerProvider | null = null;
  private buffer: AuditLogEntry[] = [];
  private flushIntervalMs = 5_000;
  private timer: ReturnType<typeof setInterval> | null = null;

  async init(providers: { fs: FsProvider; logger: LoggerProvider }): Promise<void> {
    this.fs = providers.fs;
    this.logger = providers.logger;
    this.timer = setInterval(() => this.flush(), this.flushIntervalMs);
  }

  record(action: string, actor: string, target?: string, meta?: Record<string, unknown>): void {
    this.buffer.push({
      timestamp: Date.now(),
      action,
      actor,
      target,
      meta,
    });
  }

  private async flush(): Promise<void> {
    if (!this.fs || this.buffer.length === 0) return;
    const batch = this.buffer.splice(0);
    const lines = batch.map((e) => JSON.stringify(e)).join('\n') + '\n';
    try {
      const existing = await this.fs.readFile('audit.log').catch(() => '');
      await this.fs.writeFile('audit.log', existing + lines);
    } catch {
      this.logger?.warn('[AuditLog] Flush failed, re-queuing');
      this.buffer.unshift(...batch);
    }
  }

  async dispose(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }
}
