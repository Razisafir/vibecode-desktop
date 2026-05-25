/**
 * plugins/plugin-api.ts — Typed API proxy surface exposed to plugins.
 * Scoped file system, IPC, commands, telemetry — all capability-gated.
 * Depends on kernel types.
 */

import type { Service, BootConfig, PluginManifest, PluginAPIv1 } from '../kernel/types';
import { InitPriority, PluginCapability } from '../kernel/types';

export class PluginAPI implements Service {
  readonly name = 'PluginAPI';
  readonly initPriority = InitPriority.LazyReady;

  private manifest: PluginManifest;
  private config: BootConfig | null = null;
  private capabilities: Set<PluginCapability>;
  private registeredCommands: Map<string, (...args: unknown[]) => unknown> = new Map();
  private ipcHandlers: Map<string, Set<(...args: unknown[]) => void>> = new Map();

  constructor(manifest: PluginManifest, config?: BootConfig) {
    this.manifest = manifest;
    this.config = config ?? null;
    this.capabilities = new Set(manifest.capabilities);
  }

  async init(): Promise<void> {
    this.registeredCommands.clear();
    this.ipcHandlers.clear();
  }

  /** Expose the typed API surface to the plugin sandbox. */
  expose(): PluginAPIv1 {
    return {
      fs: this.createFsSurface(),
      ipc: this.createIpcSurface(),
      commands: this.createCommandsSurface(),
      telemetry: this.createTelemetrySurface(),
    };
  }

  private requireCapability(cap: PluginCapability, action: string): void {
    if (!this.capabilities.has(cap)) {
      throw new Error(
        `Plugin "${this.manifest.id}" lacks "${cap}" capability for action: ${action}`
      );
    }
  }

  private createFsSurface(): PluginAPIv1['fs'] {
    return {
      readFile: async (path: string) => {
        this.requireCapability(PluginCapability.FileSystem, 'readFile');
        return this.config?.fs.readFile(path) ?? '';
      },
      writeFile: async (path: string, data: string) => {
        this.requireCapability(PluginCapability.FileSystem, 'writeFile');
        await this.config?.fs.writeFile(path, data);
      },
    };
  }

  private createIpcSurface(): PluginAPIv1['ipc'] {
    return {
      send: (channel: string, ...args: unknown[]) => {
        this.requireCapability(PluginCapability.IPC, 'send');
        // Stub: would forward to main process IPC bus
      },
      on: (channel: string, handler: (...args: unknown[]) => void) => {
        this.requireCapability(PluginCapability.IPC, 'on');
        const handlers = this.ipcHandlers.get(channel) ?? new Set();
        handlers.add(handler);
        this.ipcHandlers.set(channel, handlers);
      },
    };
  }

  private createCommandsSurface(): PluginAPIv1['commands'] {
    return {
      register: (id: string, handler: (...args: unknown[]) => unknown) => {
        this.requireCapability(PluginCapability.Commands, 'register');
        this.registeredCommands.set(`${this.manifest.id}:${id}`, handler);
      },
      execute: async (id: string, ...args: unknown[]) => {
        this.requireCapability(PluginCapability.Commands, 'execute');
        const handler = this.registeredCommands.get(id);
        if (!handler) throw new Error(`Command "${id}" not found`);
        return handler(...args);
      },
    };
  }

  private createTelemetrySurface(): PluginAPIv1['telemetry'] {
    return {
      trackEvent: (name: string, properties?: Record<string, unknown>) => {
        this.requireCapability(PluginCapability.Telemetry, 'trackEvent');
        // Stub: would forward to TelemetryCollector
      },
    };
  }

  async dispose(): Promise<void> {
    this.registeredCommands.clear();
    this.ipcHandlers.clear();
  }
}
