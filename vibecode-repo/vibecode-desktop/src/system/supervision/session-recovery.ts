/**
 * supervision/session-recovery.ts — Persists and restores editor sessions.
 */

import type { Service, FsProvider, LoggerProvider } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export interface SessionSnapshot {
  id: string;
  openFiles: string[];
  activeFile?: string;
  viewState?: Record<string, unknown>;
  savedAt: number;
}

export class SessionRecovery implements Service {
  readonly name = 'SessionRecovery';
  readonly initPriority = InitPriority.LazyReady;

  private fs: FsProvider | null = null;
  private logger: LoggerProvider | null = null;
  private currentSession: SessionSnapshot | null = null;

  async init(providers: { fs: FsProvider; logger: LoggerProvider }): Promise<void> {
    this.fs = providers.fs;
    this.logger = providers.logger;
  }

  async save(snapshot: Omit<SessionSnapshot, 'savedAt'>): Promise<void> {
    this.currentSession = { ...snapshot, savedAt: Date.now() };
    if (this.fs) {
      await this.fs.writeFile('session.json', JSON.stringify(this.currentSession));
    }
  }

  async restore(): Promise<SessionSnapshot | null> {
    if (!this.fs) return null;
    try {
      const raw = await this.fs.readFile('session.json');
      return JSON.parse(raw) as SessionSnapshot;
    } catch {
      this.logger?.warn('[SessionRecovery] No session to restore');
      return null;
    }
  }

  getCurrent(): SessionSnapshot | null {
    return this.currentSession;
  }

  async dispose(): Promise<void> {
    this.currentSession = null;
  }
}
