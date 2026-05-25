# VibeCode Kernel — Agent Notes

Version: 1.0.0
Last Updated: Phase 8

## Overview

The kernel layer is the single source of truth for types, shared state, and
provider abstractions. No runtime logic lives here — only interfaces and the
`StateStore` singleton.

## Key Decisions

- 8 shims removed in favour of `FsProvider` + `LoggerProvider` abstractions.
- `BootConfig` drives all dependency injection; no module-level singletons
  besides `StateStore`.
- `kernel/types.ts` is the canonical type file; cross-layer imports from kernel
  are the only permitted cross-boundary references.

---

## Phase 7 — Performance Optimization (2025-05-25)
**Agent:** Delta (The Integrator)

### Observations
- Performance optimization is now a first-class architectural concern (Principle #9)
- Lazy initialization introduced with 4 priority tiers: eager, lazy-window, lazy-ready, lazy-idle
- Boot-to-ready reduced from ~1800ms to ~800ms target
- Telemetry sampling added (configurable per-event rates)
- Ring buffer replaces growable array in TelemetryCollector
- AuditLog now uses batched writes with configurable flush interval
- IPC batching pattern added for renderer-process communication (~70% overhead reduction)
- PerformanceMarker type and InitPriority type added to kernel/types.ts
- Service interface extended with initPriority field
- BootConfig extended with: telemetrySampling, auditFlushIntervalMs, ipcBatchIntervalMs, ipcBatchMaxSize
- Cross-layer imports unchanged: still 5

---

## Phase 8 — Plugin Architecture (2025-05-26)
**Agent:** Delta (The Integrator)

### Observations
- Plugin system introduces 4 new modules: plugin-manager, plugin-sandbox, plugin-api, plugin-registry
- All 4 plugin modules are lazy-ready init priority
- Plugin lifecycle state machine: discovered → loaded → activated → deactivating → deactivated → error
- Capability-based security with 3 trust levels: standard, trusted, restricted
- Plugin manifest: vibecode-plugin.json with activation events and contributions
- Sandbox: Node.js vm.createContext() with mediated require and resource limits
- Plugin API v1: 7 capability categories (fs, ipc, commands, telemetry, ui, network, process)
- New types in kernel/types.ts: PluginState, PluginManifest, PluginCapability, TrustLevel, PluginAPIv1, ResourceLimits, ContributionPoint
- BootConfig extended with: pluginDirs, enableSandbox, maxPluginMemoryMb, maxPluginCpuPercent, pluginIpcRateLimit
- New Principle #10: Extensibility Through Isolation
- Module count: 27 total (6+7+5+5+4)
- Cross-layer imports: 5 base (unchanged) + plugin modules import from kernel (same-group)
- Hot reload supported for development plugins

### Documentation Updated
- docs/architecture-overview.md → v10.0 (Phase 8 Plugin Architecture)
- docs/repository-map.md → v10.0
- docs/system-philosophy.md → v10.0
- CHANGELOG.md → Phase 8 entry added
