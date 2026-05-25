/**
 * runtime/index.ts — Barrel export for the runtime layer.
 */

export { LifecycleManager } from './lifecycle';
export { WindowManager } from './window';
export { CspManager } from './csp';
export { SafeModeHandler } from './safe-mode';
export { TrayManager } from './tray';
export type { BrandingCallbacks } from './tray';
export { MenuManager } from './menu';
export type { MenuItem } from './menu';
export { RuntimeSafetyGuard } from './runtime-safety-guard';
