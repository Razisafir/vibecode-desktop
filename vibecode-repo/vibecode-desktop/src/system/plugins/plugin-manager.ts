/**
 * plugins/plugin-manager.ts — Central plugin lifecycle orchestrator.
 * Manages the state machine: Discovered → Loaded → Activated → Deactivated.
 * Depends on kernel, PluginSandbox, PluginRegistry. Lazy-ready init priority.
 */

import type { Service, BootConfig, PluginManifest, PluginState as PState } from '../kernel/types';
import { InitPriority, PluginState } from '../kernel/types';
import { stateStore } from '../kernel/state';
import { PluginSandbox } from './plugin-sandbox';
import { PluginRegistry } from './plugin-registry';

interface ManagedPlugin {
  id: string;
  manifest: PluginManifest;
  state: PState;
  sandbox: PluginSandbox | null;
  activatedAt?: number;
  error?: Error;
}

export class PluginManager implements Service {
  readonly name = 'PluginManager';
  readonly initPriority = InitPriority.LazyReady;

  private plugins: Map<string, ManagedPlugin> = new Map();
  private registry: PluginRegistry;
  private config: BootConfig | null = null;

  constructor() {
    this.registry = new PluginRegistry();
  }

  async init(config: BootConfig): Promise<void> {
    this.config = config;
    await this.registry.init(config);
  }

  /** Scan plugin directory and register discovered manifests. */
  async discover(pluginDir: string): Promise<void> {
    const manifests = await this.registry.scanDirectory(pluginDir);
    for (const manifest of manifests) {
      this.plugins.set(manifest.id, {
        id: manifest.id,
        manifest,
        state: PluginState.Discovered,
        sandbox: null,
      });
      stateStore.setPluginState(manifest.id, PluginState.Discovered);
    }
  }

  /** Load a plugin: create sandbox, validate capabilities. */
  async load(pluginId: string): Promise<void> {
    const plugin = this.getPluginOrThrow(pluginId);
    if (plugin.state !== PluginState.Discovered) {
      throw new Error(`Plugin "${pluginId}" cannot be loaded from state "${plugin.state}"`);
    }

    const sandbox = new PluginSandbox(plugin.manifest);
    await sandbox.init(this.config!);
    plugin.sandbox = sandbox;
    plugin.state = PluginState.Loaded;
    stateStore.setPluginState(pluginId, PluginState.Loaded);
  }

  /** Activate a loaded plugin inside its sandbox. */
  async activate(pluginId: string): Promise<void> {
    const plugin = this.getPluginOrThrow(pluginId);
    if (plugin.state !== PluginState.Loaded) {
      throw new Error(`Plugin "${pluginId}" cannot be activated from state "${plugin.state}"`);
    }

    try {
      await plugin.sandbox?.run();
      plugin.state = PluginState.Activated;
      plugin.activatedAt = Date.now();
      stateStore.setPluginState(pluginId, PluginState.Activated);
    } catch (err) {
      plugin.state = PluginState.Error;
      plugin.error = err as Error;
      stateStore.setPluginState(pluginId, PluginState.Error);
      throw err;
    }
  }

  /** Deactivate an activated plugin. */
  async deactivate(pluginId: string): Promise<void> {
    const plugin = this.plugins.get(pluginId);
    if (!plugin || plugin.state !== PluginState.Activated) return;

    await plugin.sandbox?.dispose();
    plugin.state = PluginState.Deactivated;
    stateStore.setPluginState(pluginId, PluginState.Deactivated);
  }

  /** Unload and unregister a plugin. */
  async uninstall(pluginId: string): Promise<void> {
    await this.deactivate(pluginId);
    this.plugins.delete(pluginId);
    stateStore.setPluginState(pluginId, PluginState.Uninstalled);
  }

  getPlugin(pluginId: string): ManagedPlugin | undefined {
    return this.plugins.get(pluginId);
  }

  getAllPlugins(): ManagedPlugin[] {
    return [...this.plugins.values()];
  }

  private getPluginOrThrow(id: string): ManagedPlugin {
    const plugin = this.plugins.get(id);
    if (!plugin) throw new Error(`Plugin "${id}" not found`);
    return plugin;
  }

  async dispose(): Promise<void> {
    for (const [id] of this.plugins) {
      await this.deactivate(id).catch(() => {});
    }
    this.plugins.clear();
    await this.registry.dispose();
  }
}
