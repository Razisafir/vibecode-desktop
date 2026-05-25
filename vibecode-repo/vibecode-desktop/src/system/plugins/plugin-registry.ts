/**
 * plugins/plugin-registry.ts — Manifest parsing, capability registration,
 * trust level management, and contribution points.
 * Depends on kernel types.
 */

import type { Service, BootConfig, PluginManifest, PluginCapability } from '../kernel/types';
import { InitPriority, TrustLevel, PluginCapability as Cap } from '../kernel/types';

interface RegistryEntry {
  manifest: PluginManifest;
  registeredAt: number;
  enabled: boolean;
}

export class PluginRegistry implements Service {
  readonly name = 'PluginRegistry';
  readonly initPriority = InitPriority.LazyReady;

  private entries: Map<string, RegistryEntry> = new Map();
  private config: BootConfig | null = null;

  async init(config?: BootConfig): Promise<void> {
    this.config = config ?? null;
    this.entries.clear();
  }

  /** Scan a directory for plugin manifests (package.json / vibecode-plugin.json). */
  async scanDirectory(dir: string): Promise<PluginManifest[]> {
    if (!this.config?.fs) return [];

    const manifests: PluginManifest[] = [];
    // Stub: would list dir contents and parse manifest files
    return manifests;
  }

  /** Parse and validate a raw manifest object. */
  parseManifest(raw: Record<string, unknown>): PluginManifest {
    if (!raw.id || typeof raw.id !== 'string') {
      throw new Error('Plugin manifest must have a string "id"');
    }
    if (!raw.name || typeof raw.name !== 'string') {
      throw new Error('Plugin manifest must have a string "name"');
    }
    if (!raw.version || typeof raw.version !== 'string') {
      throw new Error('Plugin manifest must have a string "version"');
    }

    return {
      id: raw.id,
      name: raw.name,
      version: raw.version,
      description: (raw.description as string) ?? '',
      main: (raw.main as string) ?? 'index.js',
      capabilities: this.parseCapabilities(raw.capabilities as string[] ?? []),
      trustLevel: this.parseTrustLevel(raw.trustLevel as string),
      contributionPoints: (raw.contributionPoints as Record<string, unknown>) ?? {},
      icon: raw.icon as string | undefined,
      author: raw.author as string | undefined,
      homepage: raw.homepage as string | undefined,
    };
  }

  /** Register a validated manifest. */
  register(manifest: PluginManifest): void {
    this.entries.set(manifest.id, {
      manifest,
      registeredAt: Date.now(),
      enabled: true,
    });
  }

  /** Unregister a plugin by ID. */
  unregister(pluginId: string): void {
    this.entries.delete(pluginId);
  }

  getManifest(pluginId: string): PluginManifest | undefined {
    return this.entries.get(pluginId)?.manifest;
  }

  getAllManifests(): PluginManifest[] {
    return [...this.entries.values()].map((e) => e.manifest);
  }

  /** Check if a plugin's trust level permits a given capability. */
  isCapabilityAllowed(trustLevel: TrustLevel, capability: PluginCapability): boolean {
    const restricted = new Set<PluginCapability>([Cap.Network, Cap.Clipboard]);
    if (restricted.has(capability) && trustLevel === TrustLevel.Untrusted) {
      return false;
    }
    if (capability === Cap.FileSystem && trustLevel === TrustLevel.Community) {
      return false; // Community plugins need explicit verification for FS
    }
    return true;
  }

  setEnabled(pluginId: string, enabled: boolean): void {
    const entry = this.entries.get(pluginId);
    if (entry) entry.enabled = enabled;
  }

  private parseCapabilities(raw: string[]): PluginCapability[] {
    const valid = new Set(Object.values(Cap));
    return raw.filter((c) => valid.has(c as PluginCapability)) as PluginCapability[];
  }

  private parseTrustLevel(raw?: string): TrustLevel {
    const valid = new Set(Object.values(TrustLevel));
    if (raw && valid.has(raw as TrustLevel)) return raw as TrustLevel;
    return TrustLevel.Untrusted; // Default to least trust
  }

  async dispose(): Promise<void> {
    this.entries.clear();
  }
}
