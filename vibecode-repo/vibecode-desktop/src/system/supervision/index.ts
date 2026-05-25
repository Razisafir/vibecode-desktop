/**
 * supervision/index.ts — Barrel export for the supervision layer.
 */

export { CrashDumpCollector } from './crash-dump';
export { SessionRecovery } from './session-recovery';
export type { SessionSnapshot } from './session-recovery';
export { CrashRecovery } from './crash-recovery';
export { Watchdog } from './watchdog';
export { AutoUpdater } from './auto-updater';
