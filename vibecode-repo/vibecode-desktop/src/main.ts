/**
 * main.ts — VibeCode Desktop IDE entry point.
 * 15-line bootstrap via BootConfig dependency injection.
 */

import { LifecycleManager } from './system/runtime/lifecycle';
import { RuntimeSafetyGuard } from './system/runtime/runtime-safety-guard';
import type { BootConfig } from './system/kernel/types';

const config: BootConfig = { fs: null!, logger: console, devMode: false, safeMode: false, dataDir: '' };
const lifecycle = new LifecycleManager();
const guard = new RuntimeSafetyGuard();

lifecycle.register(guard);
await guard.init();
await lifecycle.init(config);
