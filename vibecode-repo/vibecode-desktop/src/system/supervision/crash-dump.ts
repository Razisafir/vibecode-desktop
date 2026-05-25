/**
 * supervision/crash-dump.ts — Collects and persists crash dump entries.
 */

import type { Service, CrashDumpEntry, FsProvider, LoggerProvider } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export class CrashDumpCollector implements Service {
  readonly name = 'CrashDumpCollector';
  readonly initPriority = InitPriority.LazyReady;

  private fs: FsProvider | null = null;
  private logger: LoggerProvider | null = null;
  private pendingDumps: CrashDumpEntry[] = [];

  async init(providers: { fs: FsProvider; logger: LoggerProvider }): Promise<void> {
    this.fs = providers.fs;
    this.logger = providers.logger;
  }

  async record(entry: Omit<CrashDumpEntry, 'timestamp'>): Promise<void> {
    const dump: CrashDumpEntry = { ...entry, timestamp: Date.now() };
    this.pendingDumps.push(dump);
    this.logger?.error('[CrashDump]', dump.error);
    await this.flush();
  }

  async flush(): Promise<void> {
    if (!this.fs || this.pendingDumps.length === 0) return;
    const data = JSON.stringify(this.pendingDumps, null, 2);
    await this.fs.writeFile('crash-dumps.json', data).catch(() => {});
    this.pendingDumps = [];
  }

  getPending(): ReadonlyArray<CrashDumpEntry> {
    return this.pendingDumps;
  }

  async dispose(): Promise<void> {
    await this.flush();
    this.pendingDumps = [];
  }
}
