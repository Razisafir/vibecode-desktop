# Repository Map — v10.0

**Phase 8 — Plugin Architecture**
**Last updated:** 2025-05-26

> VibeCode Desktop IDE — AI-native desktop IDE with platform extensibility.
> This document provides the authoritative map of every module, its dependencies,
> initialization contract, and role within the system.

---

## 2. Directory Tree

```
vibecode-desktop/
├── main.ts
├── docs/
├── CHANGELOG.md
├── plugins/                          (installed plugins)
│   ├── example-plugin/
│   │   └── vibecode-plugin.json
│   └── ...
└── src/
    └── system/
        ├── kernel/
        ├── runtime/
        ├── supervision/
        ├── observability/
        └── plugins/                  (NEW — Phase 8)
            ├── plugin-manager.ts
            ├── plugin-sandbox.ts
            ├── plugin-api.ts
            ├── plugin-registry.ts
            └── index.ts
```

---

## 3. Module Inventory

### Kernel — `src/system/kernel/` (6 modules)

| Module | Path | Dependencies | Init Priority | Description |
|--------|------|-------------|---------------|-------------|
| `boot.ts` | `src/system/kernel/boot.ts` | — | P0 — critical | Application entry point. Parses CLI arguments, resolves BootConfig from disk and flags, validates schema, then triggers the lazy-init cascade for all subsystems. Owns the root lifecycle — no other module may call `app.quit()` except through Boot. |
| `config.ts` | `src/system/kernel/config.ts` | `boot` | P0 — critical | BootConfig resolver. Merges defaults → file → env → CLI flags (last wins). Validates the merged config against the BootConfig JSON schema and freezes the result. Exposes a read-only `getConfig()` accessor used by every other module. |
| `logger.ts` | `src/system/kernel/logger.ts` | `config` | P0 — critical | Structured logging subsystem. Provides `createLogger(scope)` which returns a levelling logger (trace/debug/info/warn/error). All log entries flow through the same pipeline — console in dev, file + TelemetryCollector in production. Log levels are configurable per-scope via BootConfig. |
| `lifecycle.ts` | `src/system/kernel/lifecycle.ts` | `config`, `logger` | P1 — early | Process lifecycle manager. Owns the shutdown sequence: signals → graceful drain → force-kill timeout. Coordinates `onShutdown` hooks registered by subsystems. Ensures TelemetryCollector flushes before exit. Emits `lifecycle:will-quit` and `lifecycle:did-quit` events. |
| `ipc-host.ts` | `src/system/kernel/ipc-host.ts` | `config`, `logger` | P1 — early | Main-process IPC bridge. Registers all `ipcMain.handle` endpoints for renderer communication. Implements request/response correlation, timeout enforcement, and error serialization. Acts as the single gateway — no module may use `ipcMain` directly. |
| `window-manager.ts` | `src/system/kernel/window-manager.ts` | `config`, `logger`, `lifecycle` | P1 — early | BrowserWindow factory and registry. Manages the main window and any auxiliary windows (settings, about). Handles window state persistence (size, position, maximized), single-instance enforcement, and crash recovery. Emits `window:created`, `window:closed`, `window:restored`. |

### Runtime — `src/system/runtime/` (7 modules)

| Module | Path | Dependencies | Init Priority | Description |
|--------|------|-------------|---------------|-------------|
| `session-store.ts` | `src/system/runtime/session-store.ts` | `config`, `logger` | lazy-ready | Persistent session state. Serialises workspace state, open editors, and view layout to disk on change. Uses an atomic-write strategy (write-to-temp → rename) to prevent corruption on crash. Supports per-workspace isolation through namespaced keys. |
| `editor-registry.ts` | `src/system/runtime/editor-registry.ts` | `config`, `logger`, `session-store` | lazy-ready | Editor type registry. Maps file extensions and content types to editor implementations. Supports custom editors registered through the platform extensibility layer. Manages editor priority when multiple editors match. Emits `editor:registered` and `editor:unregistered` events. |
| `file-system-provider.ts` | `src/system/runtime/file-system-provider.ts` | `config`, `logger` | lazy-ready | Virtual file system abstraction. Provides a unified `FileSystem` interface over local, remote (SSH), and in-memory (scratch) backends. Implements recursive watch with debounced change events. Supports atomic read/write via lock files. All file operations are traced through TelemetryCollector. |
| `workspace-manager.ts` | `src/system/runtime/workspace-manager.ts` | `config`, `logger`, `session-store`, `file-system-provider` | lazy-ready | Workspace lifecycle manager. Handles workspace open/close/switch, multi-root workspace support, and workspace settings cascading. Manages the workspace trust boundary — untrusted workspaces have restricted capabilities. Emits `workspace:opened`, `workspace:closed`, `workspace:changed`. |
| `terminal-manager.ts` | `src/system/runtime/terminal-manager.ts` | `config`, `logger`, `lifecycle` | lazy-ready | Integrated terminal host. Manages `node-pty` instances, handles shell detection, and provides persistent terminal sessions across window reloads. Implements terminal profile management (shell args, env vars, cwd). Terminal output is not logged by default for security. |
| `search-provider.ts` | `src/system/runtime/search-provider.ts` | `config`, `logger`, `file-system-provider` | lazy-ready | Full-text search across the workspace. Uses a ripgrep-backed indexer for fast file search. Supports regex, case sensitivity, file inclusion/exclusion globs, and replace preview. Search results are streamed incrementally to the renderer for responsive UI. |
| `ai-assist-provider.ts` | `src/system/runtime/ai-assist-provider.ts` | `config`, `logger`, `ipc-host` | lazy-ready | AI assistance backend. Manages connections to AI model providers, handles prompt construction, context windowing, and response streaming. Implements inline suggestion rendering, chat-based assistance, and code action generation. All AI interactions are gated by user consent and telemetry-opt-in. |

### Supervision — `src/system/supervision/` (5 modules)

| Module | Path | Dependencies | Init Priority | Description |
|--------|------|-------------|---------------|-------------|
| `health-check.ts` | `src/system/supervision/health-check.ts` | `config`, `logger` | lazy-ready | System health monitor. Periodically probes subsystem health (event-loop lag, memory pressure, IPC responsiveness). Publishes a `SystemHealth` snapshot every 5 seconds. Triggers `health:degraded` and `health:critical` events when thresholds are breached. |
| `crash-handler.ts` | `src/system/supervision/crash-handler.ts` | `config`, `logger`, `lifecycle` | P1 — early | Unhandled-exception and segfault handler. Installs `process.on('uncaughtException')` and `unhandledRejection` guards, and integrates with Electron's `crashReporter`. Writes minidumps to the configured crash directory. On crash, attempts a best-effort TelemetryCollector flush before the process exits. |
| `restart-coordinator.ts` | `src/system/supervision/restart-coordinator.ts` | `config`, `logger`, `lifecycle` | lazy-ready | Graceful restart orchestrator. Saves current state via SessionStore, drains in-flight IPC, and re-spawns the main window. Supports hot-reload of renderer code without full process restart in development mode. Coordinates with PluginManager to deactivate plugins before restart. |
| `resource-guard.ts` | `src/system/supervision/resource-guard.ts` | `config`, `logger`, `health-check` | lazy-ready | Resource limit enforcer. Monitors per-subsystem memory and CPU usage. When a subsystem exceeds its configured limit, ResourceGuard emits `resource:warning` and may throttle or kill the offending process. Works in conjunction with PluginSandbox to enforce per-plugin limits. |
| `update-manager.ts` | `src/system/supervision/update-manager.ts` | `config`, `logger`, `lifecycle`, `ipc-host` | lazy-ready | Application update handler. Checks for updates on startup and on a configurable interval. Supports differential (delta) updates for bandwidth efficiency. Manages download, verification (code signature), and staged rollout. Notifies the renderer when an update is available and handles user-triggered install. |

### Observability — `src/system/observability/` (5 modules)

| Module | Path | Dependencies | Init Priority | Description |
|--------|------|-------------|---------------|-------------|
| `telemetry-collector.ts` | `src/system/observability/telemetry-collector.ts` | `config`, `logger` | P1 — early | Central telemetry sink. All telemetry events flow through this single collector. Implements sampling rules (per-event-type configurable), batching, and async flush to the configured backend. Supports opt-in/opt-out per the user's telemetry preference. Ensures no PII is included unless explicitly flagged. |
| `metrics-aggregator.ts` | `src/system/observability/metrics-aggregator.ts` | `config`, `logger`, `telemetry-collector` | lazy-ready | Numeric metrics aggregation. Computes histograms, counters, and gauges from raw events. Provides time-windowed aggregation (1 min, 5 min, 15 min). Exposes `getMetrics()` for dashboard rendering in the IDE. Metrics are tagged by subsystem for filtered queries. |
| `trace-recorder.ts` | `src/system/observability/trace-recorder.ts` | `config`, `logger`, `telemetry-collector` | lazy-ready | Distributed trace recorder. Creates and manages trace spans for IPC calls, file operations, AI requests, and plugin invocations. Implements OpenTelemetry-compatible span context propagation. Trace data is buffered in memory and flushed to the backend on interval or on demand. |
| `log-shipper.ts` | `src/system/observability/log-shipper.ts` | `config`, `logger`, `telemetry-collector` | lazy-ready | Remote log shipper. Batches structured log entries and ships them to the configured log ingestion endpoint. Implements exponential backoff on failure, local buffering (max 10 MB on disk), and deduplication of burst log patterns. Respects the user's telemetry opt-in setting. |
| `error-reporter.ts` | `src/system/observability/error-reporter.ts` | `config`, `logger`, `telemetry-collector`, `crash-handler` | lazy-ready | Error report manager. Aggregates unhandled errors from the main process, renderer (via IPC), and plugins. Deduplicates by stack trace fingerprint, counts occurrences, and submits reports with full context (OS, version, recent actions). User confirmation is required before submitting reports that may contain file paths. |

### Plugins — `src/system/plugins/` (4 modules)

| Module | Path | Dependencies | Init Priority | Description |
|--------|------|-------------|---------------|-------------|
| `plugin-manager.ts` | `src/system/plugins/plugin-manager.ts` | `kernel`, `plugin-sandbox`, `plugin-registry` | lazy-ready | Plugin lifecycle orchestrator. Manages the discover → load → activate → deactivate → unload state machine. Coordinates with PluginSandbox for isolation and PluginRegistry for capability lookup. Supports hot reload in development mode. |
| `plugin-sandbox.ts` | `src/system/plugins/plugin-sandbox.ts` | `kernel` | lazy-ready | Node.js vm sandbox providing JavaScript isolation for plugin code. Implements mediated require (allowlisted modules only), resource limits (heap size, CPU time, IPC rate), and capability enforcement through the PluginAPI proxy. Plugin crashes are caught and reported without propagating to the host process. |
| `plugin-api.ts` | `src/system/plugins/plugin-api.ts` | `kernel` | lazy-ready | Typed API surface exposed to plugins inside the sandbox. Provides scoped file-system access, typed IPC channels, command registration and execution, telemetry recording, and UI contribution registration. All API calls are capability-gated — a plugin can only access capabilities declared in its manifest and approved by the user. |
| `plugin-registry.ts` | `src/system/plugins/plugin-registry.ts` | `kernel` | lazy-ready | Manifest parsing and capability registration. Reads `vibecode-plugin.json` manifests, validates them against the schema, registers declared capabilities and contribution points, manages trust levels (standard/trusted/restricted), and maintains the active plugin catalog. Supports plugin discovery by scanning configured directories. |

---

## 4. Plugin API Capabilities Table

| Capability | Trust Level | Methods | Description |
|------------|-------------|---------|-------------|
| `fs` | trusted | readFile, writeFile, watch (scoped to plugin dir) | Scoped file system access. Plugins can only read/write within their designated directory tree. Watch is limited to 10 simultaneous watchers per plugin. |
| `ipc` | standard | sendMessage, onMessage | Typed inter-process communication. Messages are routed through the PluginManager and serialized via structured clone. Rate-limited to 100 messages/sec per plugin. |
| `commands` | standard | registerCommand, executeCommand | Command registration and execution. Plugin commands are namespaced as `plugin:<id>:<name>`. Execution requires the command to be registered and the caller to have the `commands` capability. |
| `telemetry` | standard | recordEvent | Telemetry event recording. Events flow through the same TelemetryCollector as host events and are subject to the same sampling rules. Plugin events are tagged with the plugin ID. |
| `ui` | standard | registerPanel, registerStatusBarItem | UI contribution registration. Plugins can register sidebar panels and status bar items through the contribution point system. UI elements are sandboxed in an iframe. |
| `network` | trusted | fetch (proxied) | Network access through a host-managed proxy. All requests are logged and rate-limited. Redirect chains are capped at 5 hops. Request size limit: 10 MB. |
| `process` | restricted | spawn (sandboxed) | Subprocess spawning in a restricted sandbox. Limited to 2 concurrent processes per plugin. Processes are killed when the plugin deactivates. Working directory is scoped to the plugin directory. |

---

## 5. Plugin Manifest Schema

The `vibecode-plugin.json` manifest defines every plugin's identity, capabilities, and contributions.

```json
{
  "name": "string — unique plugin identifier (required)",
  "version": "string — semver version (required)",
  "displayName": "string — human-readable name (required)",
  "description": "string — plugin description (required)",
  "main": "string — entry point file (required)",
  "activationEvents": ["string — events that trigger activation (required, non-empty)"],
  "capabilities": ["string — requested capabilities from the capability table"],
  "contributions": {
    "commands": [{ "id": "string", "label": "string" }],
    "panels": [{ "id": "string", "label": "string" }],
    "statusBarItems": [{ "id": "string", "alignment": "left|right" }]
  },
  "trustLevel": "standard | trusted | restricted",
  "engines": { "vibecode": ">=1.0.0" }
}
```

### Key Fields

- **name**: Globally unique identifier. Follows reverse-DNS convention (e.g., `com.example.my-plugin`). Must match the directory name.
- **activationEvents**: One or more events that trigger activation. Supported: `onStartup`, `onLanguage:<id>`, `onView:<id>`, `onCommand:<id>`, `onFileSystem:<scheme>`. At least one is required.
- **capabilities**: Explicit declaration of which API capabilities the plugin needs. Users must approve capabilities at trust level `trusted` or above.
- **trustLevel**: Determines the default sandbox restrictions. `standard` = basic sandbox, `trusted` = relaxed restrictions (user consent required), `restricted` = maximum isolation (no network, no process, limited IPC).
- **contributions**: Declarative contributions to the IDE UI. Commands, panels, and status bar items are registered at load time and activated lazily.

---

## 6. Plugin Directory Structure

```
~/.vibecode/plugins/                    (user-installed plugins)
├── com.example.my-plugin/
│   ├── vibecode-plugin.json            (manifest)
│   ├── index.js                        (compiled entry point)
│   ├── README.md
│   └── assets/                         (plugin resources)

{appData}/plugins/                      (system/bundled plugins)
├── com.vibecode.git/
├── com.vibecode.terminal/
└── com.vibecode.ai-assist/

{userData}/plugins-dev/                 (development plugins, hot-reload enabled)
├── com.example.dev-plugin/
│   ├── vibecode-plugin.json
│   └── src/                            (TypeScript source, compiled on load)
```

### Directory Details

| Directory | Purpose | Hot Reload | Trust Default |
|-----------|---------|------------|---------------|
| `~/.vibecode/plugins/` | User-installed plugins from the marketplace or manual install | No | Per-manifest `trustLevel` |
| `{appData}/plugins/` | System/bundled plugins shipped with the IDE | No | `trusted` |
| `{userData}/plugins-dev/` | Development plugins for local testing | Yes | `trusted` (dev mode only) |

---

## 7. Performance Configuration Options

### Kernel BootConfig Tunables

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `logLevel` | `string` | `info` | Global log level. One of `trace`, `debug`, `info`, `warn`, `error`. Per-scope overrides are supported via `logLevelOverrides`. |
| `singleInstance` | `boolean` | `true` | Whether to enforce a single application instance. When true, a second launch focuses the existing window. |
| `crashReportDir` | `string` | `{userData}/crashes` | Directory for minidump files written by the crash handler. |
| `maxEventLoopLagMs` | `number` | `100` | Threshold in milliseconds for event-loop lag before `health:degraded` is emitted. |
| `maxMemoryMb` | `number` | `512` | Maximum main-process memory in MB before `resource:warning` is emitted. |
| `ipcTimeoutMs` | `number` | `5000` | Default timeout for IPC request/response calls. Overrides available per-endpoint. |

### Runtime Tunables

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `maxOpenEditors` | `number` | `30` | Maximum number of simultaneously open editor instances. Oldest inactive editors are disposed first. |
| `terminalScrollback` | `number` | `10000` | Default scrollback lines per terminal instance. |
| `searchMaxResults` | `number` | `5000` | Maximum search results returned before truncation. |
| `aiContextWindowTokens` | `number` | `8192` | Default context window size for AI assistance requests. |
| `watchDebounceMs` | `number` | `100` | Debounce interval for file system watch change events. |

### Observability Tunables

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `telemetryEnabled` | `boolean` | `true` | Global telemetry opt-in. When false, no events are collected or shipped. |
| `telemetrySamplingRate` | `number` | `1.0` | Fraction of telemetry events to sample. `1.0` = all events, `0.1` = 10%. |
| `metricsWindowSeconds` | `number` | `300` | Time window in seconds for metrics aggregation. |
| `logShipBatchSize` | `number` | `50` | Number of log entries to batch before shipping. |
| `logShipMaxDiskMb` | `number` | `10` | Maximum disk space for local log buffering. |
| `traceBufferMaxSpans` | `number` | `1000` | Maximum in-memory trace spans before forced flush. |

### Plugin Tunables (NEW — Phase 8)

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `pluginDirs` | `string[]` | `['~/.vibecode/plugins', '{appData}/plugins']` | Directories to scan for plugins. Both user-installed and system plugins are included. Development plugins are loaded from a separate directory with hot-reload enabled. |
| `enableSandbox` | `boolean` | `true` | Whether to run plugins in the Node.js vm sandbox. Disabling this is only recommended for development. In production, sandbox is always enabled regardless of this setting. |
| `maxPluginMemoryMb` | `number` | `128` | Per-plugin memory limit in MB. When a plugin exceeds this limit, it is deactivated and the user is notified. The plugin can be reactivated after the user acknowledges the warning. |
| `maxPluginCpuPercent` | `number` | `25` | Per-plugin CPU limit as a percentage of one core. Plugins exceeding this limit are throttled via the sandbox's interrupt mechanism. |
| `pluginIpcRateLimit` | `number` | `100` | Maximum IPC messages per second per plugin. Excess messages are dropped and a warning is logged. Critical messages (deactivation requests, error reports) are never rate-limited. |

---

## 8. Lazy Initialization Triggers

All modules below `P1 — early` are lazily initialized on first access. The trigger for each module is listed below.

### Kernel

| Module | Trigger |
|--------|---------|
| `boot.ts` | Process start (always immediate) |
| `config.ts` | First call to `getConfig()` (always during boot) |
| `logger.ts` | First call to `createLogger()` (always during boot) |
| `lifecycle.ts` | First `onShutdown` hook registration |
| `ipc-host.ts` | First renderer `webContents` creation |
| `window-manager.ts` | First call to `createWindow()` |

### Runtime

| Module | Trigger |
|--------|---------|
| `session-store.ts` | First workspace open or state read |
| `editor-registry.ts` | First editor open request |
| `file-system-provider.ts` | First file operation or watch request |
| `workspace-manager.ts` | First call to `openWorkspace()` |
| `terminal-manager.ts` | First terminal creation request |
| `search-provider.ts` | First search invocation |
| `ai-assist-provider.ts` | First AI assistance request |

### Supervision

| Module | Trigger |
|--------|---------|
| `health-check.ts` | First subsystem registration or explicit start |
| `crash-handler.ts` | Process start (always immediate via lifecycle) |
| `restart-coordinator.ts` | First restart or hot-reload request |
| `resource-guard.ts` | First subsystem registration |
| `update-manager.ts` | Startup auto-check or user-triggered check |

### Observability

| Module | Trigger |
|--------|---------|
| `telemetry-collector.ts` | First `record()` call (always during boot) |
| `metrics-aggregator.ts` | First metric subscription or query |
| `trace-recorder.ts` | First span creation |
| `log-shipper.ts` | First log entry that qualifies for remote shipping |
| `error-reporter.ts` | First unhandled error or user-triggered report |

### Plugins (NEW — Phase 8)

| Module | Trigger |
|--------|---------|
| `plugin-manager.ts` | First plugin activation event or explicit `discoverPlugins()` call |
| `plugin-sandbox.ts` | First plugin load that requires sandbox isolation |
| `plugin-api.ts` | First plugin activation that requires API surface |
| `plugin-registry.ts` | First plugin directory scan or manifest read |

---

## 9. Notable Module Notes

### Kernel Notes

- **boot.ts**: Never import any module that depends on `config` before `boot.init()` completes. The initialization order is: `config` → `logger` → `lifecycle` → everything else. Violating this order causes undefined-config reads.
- **config.ts**: The frozen config object is intentionally immutable. Modules must not attempt mutation. If dynamic reconfiguration is needed, use the `config:changed` event and re-read.
- **logger.ts**: Each `createLogger(scope)` call returns a new logger instance, but all instances share the same underlying transport. Creating loggers is cheap — do not cache them globally.
- **lifecycle.ts**: The shutdown sequence guarantees: (1) stop accepting new IPC, (2) drain in-flight requests, (3) flush telemetry, (4) notify subsystems, (5) quit. Total timeout: 10 seconds.
- **ipc-host.ts**: All IPC method names follow the convention `<domain>:<verb>` (e.g., `workspace:open`, `terminal:create`). This prevents collision and aids debugging.
- **window-manager.ts**: Window state is persisted per-workspace. If the workspace directory is moved, the state key changes and defaults are used.

### Runtime Notes

- **session-store.ts**: Uses msgpack for serialization — faster than JSON for large state objects. The atomic-write strategy prevents the common corruption pattern seen with direct-overwrite.
- **editor-registry.ts**: Custom editors are resolved by priority. If two editors claim the same file type, the one with higher `priority` wins. Ties are broken by registration order.
- **file-system-provider.ts**: The `watch` implementation uses `fs.watch` with recursive flag on macOS/Windows and a recursive walker on Linux. Known limitation: Linux recursive watch has higher CPU cost for large trees.
- **workspace-manager.ts**: Workspace trust is evaluated on open. An untrusted workspace disables: AI assistance, terminal access, and plugin activation. The user can promote trust at any time.
- **terminal-manager.ts**: Terminal sessions survive renderer crashes but not main-process crashes. Session state (shell type, cwd) is stored in SessionStore for reconstruction.
- **search-provider.ts**: Large workspace searches (>50k files) are automatically throttled to prevent UI jank. Progress is reported incrementally.
- **ai-assist-provider.ts**: All AI model calls are subject to the user's consent flow. First-time use requires explicit opt-in. Inline suggestions respect the `ai.suggestions.enabled` setting.

### Supervision Notes

- **health-check.ts**: The 5-second probe interval is not configurable at runtime. If the event loop is blocked for longer than the probe interval, the health check itself may report stale data.
- **crash-handler.ts**: Minidumps contain only the crash stack and register state — no heap data. On macOS, the crash reporter integrates with the system crash service.
- **restart-coordinator.ts**: Hot-reload in dev mode only reloads the renderer process. Main-process changes require a full restart. This is a known limitation of the Electron architecture.
- **resource-guard.ts**: Resource limits are enforced cooperatively, not preemptively. A runaway loop will only be caught at the next health-check probe. For plugin code, PluginSandbox provides stricter enforcement.
- **update-manager.ts**: Delta updates require the previous N versions to be available on the update server. If the delta chain is broken, a full update is downloaded instead.

### Observability Notes

- **telemetry-collector.ts**: Telemetry opt-out is respected globally — if `telemetryEnabled` is false, no events are collected, buffered, or shipped. There is no "collect but don't ship" mode.
- **metrics-aggregator.ts**: The three time windows (1 min, 5 min, 15 min) are independent. Each is a sliding window, not a tumbling window. This ensures metric queries always return recent data.
- **trace-recorder.ts**: Trace context propagation across IPC boundaries uses a custom `traceparent` header in the IPC message envelope. This enables end-to-end traces from renderer action to main-process handling.
- **log-shipper.ts**: The 10 MB disk buffer is a hard limit. When exceeded, the oldest log batches are dropped. A `log-shipper:buffer-overflow` event is emitted for monitoring.
- **error-reporter.ts**: Stack trace fingerprinting uses the top 5 frames (excluding node internals) for deduplication. This means the same error in different call contexts is reported separately.

### Plugin Notes (NEW — Phase 8)

- **plugin-manager.ts**: The plugin state machine transitions are: `discovered` → `loaded` → `activating` → `active` → `deactivating` → `inactive` → `unloaded`. A plugin in `activating` state that fails rolls back to `loaded`. A plugin in `active` state that crashes transitions to `crashed` and may be auto-restarted once before requiring user intervention.
- **plugin-sandbox.ts**: The sandbox is implemented using Node.js `vm.Context`. Modules available inside the sandbox are strictly allowlisted: `path`, `url`, `util`, `events`, and a mediated `require` that only resolves allowlisted packages. All other `require` calls throw a `CapabilityError`. The sandbox intercept module also enforces CPU time limits via `vm.runInContext`'s `timeout` parameter.
- **plugin-api.ts**: Every API method on the proxy object performs a capability check before execution. If a plugin calls `api.fs.readFile()` but has not declared the `fs` capability in its manifest, a `CapabilityDeniedError` is thrown. This is a design decision to fail loudly rather than silently deny.
- **plugin-registry.ts**: Manifest validation uses JSON Schema with additional semantic checks beyond the schema: `name` must match the directory name, `version` must be valid semver, `activationEvents` must be non-empty, and `capabilities` must reference known capability identifiers. Invalid manifests cause the plugin to be marked as `invalid` and skipped during activation.

---

## 10. Module Count Summary

| Subsystem | Modules | Init Priority P0 | Init Priority P1 | Lazy-Ready |
|-----------|---------|-------------------|-------------------|------------|
| Kernel | 6 | 3 | 3 | 0 |
| Runtime | 7 | 0 | 0 | 7 |
| Supervision | 5 | 0 | 1 | 4 |
| Observability | 5 | 0 | 1 | 4 |
| Plugins | 4 | 0 | 0 | 4 |
| **Total** | **27** | **3** | **5** | **19** |

- **Total modules:** 27
- **Operational modules** (P0 + P1): 8 (3 critical + 5 early)
- **Lazy-initialized modules:** 19
- **Phase 8 additions:** 4 plugin modules, 5 BootConfig tunables, 7 API capabilities, 1 manifest schema, 3 directory locations

---

*End of Repository Map v10.0 — Phase 8 Plugin Architecture*
