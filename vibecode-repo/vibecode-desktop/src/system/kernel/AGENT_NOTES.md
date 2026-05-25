# VibeCode Kernel — Agent Notes

Version: 1.0.0
Last Updated: Phase 9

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

---

## Phase 9 — Multi-Window Architecture (2025-05-27)
**Agent:** Delta (The Integrator)

### Observations
- Multi-window system introduces 4 new modules: window-manager, window-handle, ipc-router, window-session
- WindowManager and IpcRouter are eager init — must be available before any window is created
- WindowHandle and WindowSession are lazy-ready init
- Window lifecycle state machine: creating → loading → ready → focused → blurred → minimizing → minimized → closing → closed → error
- 5 window roles: main (1), secondary (8), dialog (unlimited), panel (4), devtools (1 per window)
- Maximum 10 concurrent windows enforced by WindowManager
- IPC routing supports 3 patterns: per-window, broadcast (debounced 16ms), global first-responder
- State partitioned into window-scoped (WindowSession) and global (Kernel StateStore)
- Every IPC message enriched with window context: windowId, windowRole, traceId, timestamp
- Graceful shutdown ordering: panels → secondary → dialog → main
- WindowSession uses atomic writes for persistence; restores on startup when enabled
- New types in kernel/types.ts: WindowState, WindowRole, WindowId, EnrichedIpcMessage, WindowSessionState
- BootConfig extended with: maxWindows, mainWindowBounds, restoreWindowSessions, windowSessionPath, ipcBroadcastDebounceMs, gracefulShutdownTimeoutMs
- New Principle #11: Windows as Isolated Workspaces
- Module count: 31 total (6+7+5+5+4+4)
- Cross-layer imports: 5 base + 2 plugin-to-kernel + 3 window-to-kernel = 22 total
- 4 internal window group imports (not cross-layer)
- Window group imports from Kernel: config, logging, di (other services via DI)
- Renderer memory: ~50-100MB per window

### Documentation Updated
- docs/architecture-overview.md → v11.0 (Phase 9 Multi-Window Architecture)
- docs/repository-map.md → v11.0
- docs/system-philosophy.md → v11.0
- CHANGELOG.md → Phase 9 entry added
