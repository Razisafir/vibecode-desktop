/**
 * observability/index.ts — Barrel export for the observability layer.
 */

export { TelemetryCollector } from './telemetry';
export type { TelemetryEvent } from './telemetry';
export { HealthServer } from './health-server';
export { AuditLog } from './audit-log';
export { StatusProvider } from './status-provider';
export { FailureMap } from './failure-map';
export type { FailureEntry } from './failure-map';
