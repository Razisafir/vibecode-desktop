/**
 * plugins/plugin-sandbox.ts — Node.js vm sandbox with mediated require,
 * resource limits (CPU, memory, IPC rate), and capability enforcement.
 * Depends on kernel types.
 */

import type { Service, BootConfig, PluginManifest, ResourceLimits } from '../kernel/types';
import { InitPriority, PluginCapability } from '../kernel/types';
import { PluginAPI } from './plugin-api';

const DEFAULT_LIMITS: ResourceLimits = {
  maxCpuMs: 5000,
  maxMemoryBytes: 64 * 1024 * 1024, // 64 MB
  maxIpcCallsPerSecond: 30,
  maxFileSystemOpsPerSecond: 100,
};

export class PluginSandbox implements Service {
  readonly name = 'PluginSandbox';
  readonly initPriority = InitPriority.LazyReady;

  private manifest: PluginManifest;
  private limits: ResourceLimits;
  private api: PluginAPI | null = null;
  private context: Record<string, unknown> | null = null;
  private ipcCallCount = 0;
  private fsCallCount = 0;
  private secondStart = Date.now();

  constructor(manifest: PluginManifest, limits?: Partial<ResourceLimits>) {
    this.manifest = manifest;
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  async init(config?: BootConfig): Promise<void> {
    this.api = new PluginAPI(this.manifest, config);
    await this.api.init();

    this.context = {
      require: this.createMediatedRequire(),
      console: this.createSandboxedConsole(),
      setTimeout,
      clearTimeout,
      __pluginApi: this.api.expose(),
    };
  }

  /** Run the plugin entry point inside the sandbox. */
  async run(): Promise<void> {
    if (!this.context) throw new Error('Sandbox not initialized');
    // Stub: would use Node.js vm.createContext / vm.runInContext
    console.log(`[PluginSandbox] Running plugin: ${this.manifest.id}`);
  }

  private createMediatedRequire(): (module: string) => unknown {
    const allowed = new Set(['path', 'util']);
    const capabilities = new Set(this.manifest.capabilities);

    return (module: string) => {
      if (!allowed.has(module) && !capabilities.has(PluginCapability.Network)) {
        throw new Error(`Plugin "${this.manifest.id}" cannot require "${module}"`);
      }
      return require(module); // eslint-disable-line @typescript-eslint/no-var-requires
    };
  }

  private createSandboxedConsole(): Pick<Console, 'log' | 'warn' | 'error'> {
    const prefix = `[plugin:${this.manifest.id}]`;
    return {
      log: (...args: unknown[]) => console.log(prefix, ...args),
      warn: (...args: unknown[]) => console.warn(prefix, ...args),
      error: (...args: unknown[]) => console.error(prefix, ...args),
    };
  }

  checkIpcRate(): boolean {
    this.resetCountersIfNeeded();
    return ++this.ipcCallCount <= this.limits.maxIpcCallsPerSecond;
  }

  checkFsRate(): boolean {
    this.resetCountersIfNeeded();
    return ++this.fsCallCount <= this.limits.maxFileSystemOpsPerSecond;
  }

  private resetCountersIfNeeded(): void {
    const now = Date.now();
    if (now - this.secondStart >= 1000) {
      this.ipcCallCount = 0;
      this.fsCallCount = 0;
      this.secondStart = now;
    }
  }

  async dispose(): Promise<void> {
    this.context = null;
    await this.api?.dispose();
    this.api = null;
  }
}
