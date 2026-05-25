/**
 * kernel/types.ts — Single source of truth for all VibeCode type definitions.
 * Covers Phases 1–8: core services, lazy init, performance, IPC batching,
 * telemetry sampling, and the full plugin system surface.
 */

// ── Init Priority (Phase 7: lazy initialization) ──────────────────────────

export enum InitPriority {
  Eager       = 'eager',
  LazyWindow  = 'lazy-window',
  LazyReady   = 'lazy-ready',
  LazyIdle    = 'lazy-idle',
}

// ── Service Interface ──────────────────────────────────────────────────────

export interface Service {
  readonly name: string;
  readonly initPriority: InitPriority;
  init(): Promise<void>;
  dispose(): Promise<void>;
}

// ── Provider Abstractions (8 shims removed → FsProvider / LoggerProvider) ──

export interface FsProvider {
  readFile(path: string): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
}

export interface LoggerProvider {
  info(msg: string, ...args: unknown[]): void;
  warn(msg: string, ...args: unknown[]): void;
  error(msg: string, ...args: unknown[]): void;
  debug(msg: string, ...args: unknown[]): void;
}

// ── BootConfig (DI container) ─────────────────────────────────────────────

export interface BootConfig {
  readonly fs: FsProvider;
  readonly logger: LoggerProvider;
  readonly devMode: boolean;
  readonly safeMode: boolean;
  readonly dataDir: string;
}

// ── Global State ───────────────────────────────────────────────────────────

export interface PerformanceMarker {
  name: string;
  timestamp: number;
  duration?: number;
}

export interface GlobalState {
  booted: boolean;
  safeMode: boolean;
  devMode: boolean;
  performanceMarkers: PerformanceMarker[];
  pluginStates: Record<string, PluginState>;
  activeWindowCount: number;
  lastCrashTimestamp?: number;
}

// ── Telemetry Sampling (Phase 7) ──────────────────────────────────────────

export interface SamplingConfig {
  rate: number;          // 0–1 probability of sampling an event
  maxEventsPerSecond: number;
  enableRingBuffer: boolean;
  ringBufferSize: number;
}

// ── IPC Batching (Phase 7) ────────────────────────────────────────────────

export interface IPCBatch {
  channel: string;
  messages: unknown[];
  flushIntervalMs: number;
}

// ── Plugin System (Phase 8) ───────────────────────────────────────────────

export enum PluginState {
  Discovered  = 'discovered',
  Loaded      = 'loaded',
  Activated   = 'activated',
  Deactivated = 'deactivated',
  Error       = 'error',
  Uninstalled = 'uninstalled',
}

export enum TrustLevel {
  Core      = 'core',
  Verified  = 'verified',
  Community = 'community',
  Untrusted = 'untrusted',
}

export enum PluginCapability {
  FileSystem  = 'file-system',
  IPC         = 'ipc',
  Commands    = 'commands',
  Telemetry   = 'telemetry',
  Network     = 'network',
  Clipboard   = 'clipboard',
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  main: string;
  capabilities: PluginCapability[];
  trustLevel: TrustLevel;
  contributionPoints: Record<string, unknown>;
  icon?: string;
  author?: string;
  homepage?: string;
}

export interface ResourceLimits {
  maxCpuMs: number;
  maxMemoryBytes: number;
  maxIpcCallsPerSecond: number;
  maxFileSystemOpsPerSecond: number;
}

export interface PluginAPIv1 {
  fs: {
    readFile(path: string): Promise<string>;
    writeFile(path: string, data: string): Promise<void>;
  };
  ipc: {
    send(channel: string, ...args: unknown[]): void;
    on(channel: string, handler: (...args: unknown[]) => void): void;
  };
  commands: {
    register(id: string, handler: (...args: unknown[]) => unknown): void;
    execute(id: string, ...args: unknown[]): Promise<unknown>;
  };
  telemetry: {
    trackEvent(name: string, properties?: Record<string, unknown>): void;
  };
}

// ── Cross-layer Types ─────────────────────────────────────────────────────

export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  latencyMs: number;
  details?: string;
}

export interface CrashDumpEntry {
  timestamp: number;
  error: string;
  stack?: string;
  sessionId: string;
}

export interface AuditLogEntry {
  timestamp: number;
  action: string;
  actor: string;
  target?: string;
  meta?: Record<string, unknown>;
}
