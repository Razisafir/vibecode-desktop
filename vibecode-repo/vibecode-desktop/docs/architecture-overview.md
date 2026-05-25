# Architecture Overview — v10.0

**Phase 8 — Plugin Architecture**
**Last updated:** 2025-05-26

---

## Table of Contents

1. [Overview](#overview)
2. [ASCII Architecture Diagram](#ascii-architecture-diagram)
3. [Layer Descriptions](#layer-descriptions)
4. [Dependency Graph](#dependency-graph)
5. [Plugin System Architecture](#plugin-system-architecture)
6. [Startup Sequence](#startup-sequence)
7. [Cross-Layer Import Rules](#cross-layer-import-rules)
8. [DI Patterns](#di-patterns)
9. [Phase 7 — Performance Optimizations](#phase-7--performance-optimizations)
10. [Known Issues](#known-issues)
11. [Phase History](#phase-history)

---

## Overview

VibeCode is an AI-native desktop IDE — an AI-Native Desktop Operating Environment
designed from the ground up for production-grade reliability, not a fork or reskin of
any existing editor. The system comprises **27 modules** organized across a layered
architecture with clear dependency boundaries.

As of Phase 8, the module count has grown from 23 to 27 with the introduction of the
**Plugins** module group. The plugin system provides the platform extensibility
framework, enabling third-party and first-party extensions to augment VibeCode's
capabilities without compromising process isolation or security boundaries.

The architecture is organized into **four primary layers** plus a cross-cutting
**Plugins** module group:

| Layer          | Modules | Responsibility                                        |
|----------------|---------|-------------------------------------------------------|
| Kernel         | 6       | Foundational services: config, logging, IPC, state, DI, lifecycle |
| Runtime        | 7       | Editor, AI, terminal, file system, search, git, language services |
| Supervision    | 5       | Health monitoring, crash recovery, watchdog, metrics, process supervisor |
| Observability  | 5       | Telemetry, tracing, error tracking, audit log, performance monitor |
| **Plugins**    | 4       | Plugin lifecycle, sandboxing, API surface, manifest registry (Phase 8) |

The Kernel is always eager — every module initializes before the application window
opens. Runtime splits between eager (editor) and lazy-window (terminal, git) groups.
Supervision and Observability are lazy-ready and lazy-idle respectively, deferring
initialization until after `app.ready`. Plugins form a **cross-cutting** module group
that sits alongside the Application layer and consumes Kernel services through the
Service interface; they are initialized in the lazy-ready phase alongside Supervision.

---

## ASCII Architecture Diagram

```
┌─────────────────────────────────────────────────────┐
│                    APPLICATION                       │
├─────────────────────────────────────────────────────┤
│         PLUGINS (4 modules — Phase 8)                │
│   plugin-manager · plugin-sandbox                    │
│   plugin-api · plugin-registry                      │
│   ── lazy-ready group (start after app.ready) ──     │
├─────────────────────────────────────────────────────┤
│              OBSERVABILITY (5 modules)               │
│   ── lazy-idle group ──                              │
├─────────────────────────────────────────────────────┤
│              SUPERVISION (5 modules)                 │
│   ── lazy-ready group ──                             │
├─────────────────────────────────────────────────────┤
│               RUNTIME (7 modules)                    │
│   ── eager + lazy-window groups ──                   │
├─────────────────────────────────────────────────────┤
│                KERNEL (6 modules)                    │
│   ── always eager ──                                 │
└─────────────────────────────────────────────────────┘
```

### Module Distribution by Init Group

```
  eager (8)          lazy-ready (9)       lazy-window (5)     lazy-idle (5)
  ──────────         ─────────────        ─────────────       ────────────
  kernel/config      supervision/*        runtime/terminal     observability/*
  kernel/logging     plugins/*            runtime/git
  kernel/ipc                              runtime/search
  kernel/state                             runtime/language
  kernel/di
  kernel/lifecycle
  runtime/editor
```

---

## Layer Descriptions

### Kernel — `src/system/kernel/`

The Kernel is the foundation of VibeCode. Every Kernel module is **always eager** —
it must be fully initialized before any other layer begins startup. The Kernel
provides the Service interface that all upper layers consume through dependency
injection.

| Module              | Purpose                                                     | Init Priority |
|---------------------|-------------------------------------------------------------|---------------|
| `config.ts`         | Hierarchical configuration: defaults → file → env → CLI     | eager         |
| `logging.ts`        | Structured logging with log levels, rotation, and sinks     | eager         |
| `ipc.ts`            | Type-safe inter-process communication (main ↔ renderer)     | eager         |
| `state.ts`          | Global reactive state tree with transactional updates       | eager         |
| `di.ts`             | Dependency injection container with lifecycle-aware scoping  | eager         |
| `lifecycle.ts`      | Application lifecycle management: init, ready, shutdown     | eager         |

**Key invariants:**

- Kernel modules never import from Runtime, Supervision, Observability, or Plugins.
- All Kernel services are registered as singletons in the DI container.
- Kernel initialization is sequential and deterministic (config → logging → ipc → state → di → lifecycle).
- No Kernel module performs I/O that depends on the network or filesystem beyond config loading.

### Runtime — `src/system/runtime/`

The Runtime layer contains all user-facing functionality. It is split into two init
groups: the editor is eager (required for the initial window), while terminal, git,
search, and language services are lazy-window (initialized when their corresponding
UI panel is first opened).

| Module              | Purpose                                                     | Init Priority |
|---------------------|-------------------------------------------------------------|---------------|
| `editor.ts`         | Code editor orchestration: buffers, views, cursors, undo    | eager         |
| `ai.ts`             | AI integration: completions, chat, inline suggestions       | eager         |
| `terminal.ts`       | Integrated terminal with PTY management and multiplexing    | lazy-window   |
| `file-system.ts`    | Virtual file system with watchers and access control        | eager         |
| `search.ts`         | Full-text search, symbol search, replace across workspace   | lazy-window   |
| `git.ts`            | Git integration: status, diff, blame, branch management     | lazy-window   |
| `language.ts`       | Language Server Protocol client and grammar orchestration    | lazy-window   |

**Key invariants:**

- Runtime modules may import from Kernel only (no cross-imports within Runtime).
- The `editor` module is the only eager Runtime module because the application window
  requires it to render.
- Lazy-window modules initialize on first access through the DI container's `lazy()`
  factory pattern.
- AI module is eager because AI-native features are a core part of the VibeCode
  identity — inline suggestions must be available from the first keystroke.

### Supervision — `src/system/supervision/`

The Supervision layer monitors system health and recovers from failures. All
Supervision modules are **lazy-ready** — they initialize after `app.ready` but before
any user interaction begins.

| Module              | Purpose                                                     | Init Priority |
|---------------------|-------------------------------------------------------------|---------------|
| `health-monitor.ts` | Continuous health checks: CPU, memory, event loop lag       | lazy-ready    |
| `crash-recovery.ts` | Crash detection, state preservation, automatic restart      | lazy-ready    |
| `watchdog.ts`       | Watchdog timer for unresponsive processes and services      | lazy-ready    |
| `metrics.ts`        | Internal metrics collection and aggregation                 | lazy-ready    |
| `process-supervisor.ts` | Child process lifecycle management and zombie reaping   | lazy-ready    |

**Key invariants:**

- Supervision modules may import from Kernel only.
- Health checks run on a 5-second interval (configurable).
- Crash recovery preserves editor state (open buffers, cursor positions, unsaved changes)
  to a recovery file on every state change.
- The watchdog timer has a configurable threshold (default: 30s for main process,
  10s for renderer process).

### Observability — `src/system/observability/`

The Observability layer provides insight into system behavior for debugging and
monitoring. All Observability modules are **lazy-idle** — they initialize during
the first idle callback after `app.ready`, minimizing impact on perceived startup
time.

| Module              | Purpose                                                     | Init Priority |
|---------------------|-------------------------------------------------------------|---------------|
| `telemetry.ts`      | Usage telemetry with privacy-first sampling (1:10 default)  | lazy-idle     |
| `tracing.ts`        | Distributed tracing with span correlation across processes   | lazy-idle     |
| `error-tracking.ts` | Error capture, aggregation, deduplication, and reporting     | lazy-idle     |
| `audit-log.ts`      | Security-relevant action audit trail with tamper detection   | lazy-idle     |
| `performance-monitor.ts` | Performance profiling, flame graphs, bottleneck detection | lazy-idle     |

**Key invariants:**

- Observability modules may import from Kernel only.
- Telemetry sampling rate is configurable (default: 10%, max: 100%).
- Audit log entries are append-only and cryptographically chained (SHA-256 hash chain).
- Error tracking deduplicates by stack trace fingerprint (top 5 frames).
- Performance monitor uses statistical sampling — not every function call is timed.

### Plugins — `src/system/plugins/`

The Plugins layer provides the platform extensibility framework for VibeCode. It is
NOT part of the traditional 4-layer stack — it sits alongside the Application layer
and consumes services through the Kernel's Service interface. Plugins are managed as
dynamic lazy-ready services that initialize after the core application has reached
the `app.ready` state.

The plugin system enables third-party and first-party extensions to augment
VibeCode's capabilities without compromising process isolation or security boundaries.
It is designed as a **platform extensibility** framework — a purpose-built system
for VibeCode's architecture, not a compatibility layer for any external extension
format.

| Module              | Purpose                                                     | Init Priority |
|---------------------|-------------------------------------------------------------|---------------|
| `plugin-manager.ts` | Plugin lifecycle: discover, load, activate, deactivate, unload, reload | lazy-ready |
| `plugin-sandbox.ts` | Node.js vm sandbox with mediated require and resource limits | lazy-ready  |
| `plugin-api.ts`     | Typed API proxy surface for plugins; capability-gated        | lazy-ready    |
| `plugin-registry.ts`| Manifest parsing, capability registration, trust levels, contributions | lazy-ready |

**Key invariants:**

- Plugin modules may import from Kernel only (same as other upper layers).
- Within the Plugins group, modules may import from each other freely.
- All plugin code runs inside the `plugin-sandbox` vm context — no direct access to
  Node.js internals or VibeCode's module scope.
- Plugin API calls are capability-gated: each call checks the plugin's declared and
  approved capabilities before execution.
- Plugin initialization is non-blocking — a misbehaving plugin cannot delay the
  application's `app.ready` signal.

---

## Dependency Graph

```
                    ┌──────────┐
                    │  main.ts │  (15 lines)
                    └────┬─────┘
                         │
          ┌──────────────┼──────────────────┐
          ▼              ▼                  ▼
   ┌────────────┐ ┌─────────────┐  ┌──────────────┐
   │  Runtime   │ │ Supervision │  │ Observability │
   └─────┬──────┘ └──────┬──────┘  └──────┬───────┘
         │               │                 │
         ▼               ▼                 ▼
   ┌─────────────────────────────────────────────┐
   │                KERNEL (6 mods)               │
   └─────────────────────────┬───────────────────┘
                             │
                    ┌────────┴────────┐
                    │  PLUGINS (4)    │
                    │  plugin-manager │
                    │  plugin-sandbox │
                    │  plugin-api     │
                    │  plugin-registry│
                    └─────────────────┘
```

### Internal Plugin Group Dependencies

```
  plugin-manager ─────► plugin-registry   (reads manifests)
  plugin-manager ─────► plugin-sandbox    (creates sandbox contexts)
  plugin-manager ─────► plugin-api        (creates API proxies)
  plugin-api     ─────► plugin-registry   (reads capabilities)
  plugin-sandbox ─────► plugin-api        (injects API into sandbox)
```

### Cross-Layer Import Count

| From           | To              | Count | Notes                                       |
|----------------|-----------------|-------|---------------------------------------------|
| Runtime        | Kernel          | 5     | config, logging, ipc, state, di             |
| Supervision    | Kernel          | 5     | config, logging, ipc, state, di             |
| Observability  | Kernel          | 5     | config, logging, ipc, state, di             |
| Plugins        | Kernel          | 2     | config, di (other services accessed via DI) |
| Plugins (internal) | Plugins (internal) | 5 | Same-group imports, not cross-layer         |

**Total cross-layer imports: 17** (5 × 3 upper layers + 2 plugin-to-kernel)

---

## Plugin System Architecture

Phase 8 introduces the complete plugin system — a platform extensibility framework
that enables dynamic, sandboxed extensions to augment VibeCode's capabilities. This
section covers the full architecture of the plugin subsystem.

### A. Plugin Lifecycle State Machine

Every plugin instance transitions through a well-defined state machine. The state
machine ensures deterministic behavior during plugin operations and provides clear
error handling and recovery paths.

```
                 ┌────────────┐
                 │ discovered │ ← PluginRegistry.scan()
                 └─────┬──────┘
                       │ PluginManager.load()
                       ▼
                 ┌────────────┐
          ┌─────│   loaded    │─────┐
          │     └─────┬──────┘     │
          │            │            │ unload()
   error()│   PluginManager        │
          │     .activate()        │
          │            │            │
          │            ▼            │
          │     ┌────────────┐     │
          │     │  activated  │────┘
          │     └─────┬──────┘
          │            │ deactivate()
          │            ▼
          │     ┌──────────────┐
          └────►│ deactivating │
                └─────┬────────┘
                      │
                      ▼
                ┌─────────────┐
                │ deactivated │──→ (re-activate or unload)
                └─────────────┘
```

#### State Transition Details

| Transition          | Trigger                            | Actions Performed                                                        | Error Handling                                     |
|---------------------|------------------------------------|--------------------------------------------------------------------------|----------------------------------------------------|
| → discovered        | `PluginRegistry.scan()`            | Read manifest from plugin directory; validate schema; register in index  | Invalid manifest → skip + log warning              |
| discovered → loaded | `PluginManager.load(id)`           | Create sandbox context; resolve dependencies; inject API proxy           | Load failure → remain discovered + log error       |
| loaded → activated  | `PluginManager.activate(id)`       | Execute plugin activation function; register contributions; emit events  | Activation error → move to deactivating → deactivated |
| activated → deactivating | `PluginManager.deactivate(id)` | Call plugin deactivate hook; unregister contributions; drain IPC queue   | Timeout (5s) → force deactivate + log warning      |
| deactivating → deactivated | (automatic after cleanup)   | Release sandbox resources; clear plugin state                            | N/A (terminal state)                               |
| activated → loaded  | `PluginManager.unload(id)`         | Deactivate first (if activated), then destroy sandbox context            | Force unload on timeout                            |
| any → discovered    | `PluginManager.reload(id)`         | Unload → discover → load → activate (if was activated)                   | Rollback to previous state on failure              |
| loaded/activated → discovered | `error()` handler        | Unrecoverable error in plugin; force cleanup and reset                   | Best-effort cleanup; log full error trace          |

#### State Invariants

1. A plugin in `discovered` state has no sandbox context and no API proxy.
2. A plugin in `loaded` state has a sandbox context and API proxy but has not executed
   its activation function.
3. A plugin in `activated` state has executed its activation function and may have
   registered contributions (commands, views, status bar items, etc.).
4. A plugin in `deactivating` state is executing its cleanup hooks; no new API calls
   are accepted (queued for drain or dropped after timeout).
5. A plugin in `deactivated` state retains its sandbox context but all contributions
   are unregistered and IPC is closed.
6. Only one state transition may be in progress for a given plugin at any time
   (transitions are serialized per plugin).

### B. Plugin API Surface Overview

Plugins interact with VibeCode through a typed, capability-gated API proxy. Every
API call is checked against the plugin's declared and approved capabilities before
execution. Unauthorized calls throw a `PermissionDeniedError`.

| Category      | Capabilities                                        | Trust Level Required |
|---------------|-----------------------------------------------------|----------------------|
| File System   | read, write, watch (scoped to plugin dir)           | trusted              |
| IPC           | sendMessage, onMessage (typed channels)             | standard             |
| Commands      | register, execute (namespaced by plugin ID)         | standard             |
| Telemetry     | recordEvent (sampled at global rate)                | standard             |
| UI            | registerPanel, registerStatusBarItem                | standard             |
| Network       | fetch (proxied, rate-limited, CORS-enforced)        | trusted              |
| Process       | spawn (sandboxed, resource-limited, time-boxed)     | restricted           |

#### Trust Levels

| Trust Level | Description                                                                  | Approval Required      |
|-------------|------------------------------------------------------------------------------|------------------------|
| standard    | Default trust for all installed plugins. Safe capabilities only.             | Auto-approved on install |
| trusted     | Extended capabilities (file system, network). Requires explicit user grant.  | User dialog on first use |
| restricted  | Dangerous capabilities (process spawning). Requires admin-level approval.    | Settings panel only    |
| internal    | VibeCode built-in plugins only. Full access to all APIs.                     | N/A (not for external) |

#### Capability Declaration (manifest)

```typescript
// In plugin manifest (vibecode-plugin.json)
{
  "id": "com.example.my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "capabilities": {
    "fileSystem": ["read", "watch"],        // requires trusted
    "ipc": ["sendMessage", "onMessage"],     // standard
    "commands": ["register", "execute"],     // standard
    "telemetry": ["recordEvent"],            // standard
    "ui": ["registerStatusBarItem"]          // standard
  },
  "activationEvents": ["onLanguage:typescript", "onCommand:myPlugin.hello"],
  "trustLevel": "trusted"
}
```

### C. Sandbox Architecture

Plugin code executes inside a Node.js `vm.createContext()` sandbox with strict
isolation boundaries. The sandbox prevents plugins from accessing VibeCode internals,
Node.js native modules, or the file system outside their declared scope.

#### Sandbox Creation Flow

```
  PluginManager.load(id)
       │
       ▼
  PluginSandbox.create(manifest)
       │
       ├─── Create vm.Context with frozen global baseline
       │    ├── console (proxied, rate-limited)
       │    ├── setTimeout / setInterval (resource-limited)
       │    ├── Promise (native)
       │    ├── JSON, Math, Date, RegExp (native)
       │    └── ArrayBuffer, TypedArray (native)
       │
       ├─── Inject mediated require()
       │    ├── Allowlist: path, util, url, querystring, assert
       │    ├── Blocked: fs, child_process, net, http, crypto (unless capability)
       │    └── Each require() call is logged and rate-limited
       │
       ├─── Inject PluginAPI proxy (capability-gated)
       │    └── Each method checks capability before execution
       │
       ├─── Apply resource limits
       │    ├── Max heap size: configurable (default 128 MB)
       │    ├── CPU time slice: configurable (default 25% per 100ms window)
       │    └── IPC rate: configurable (default 100 msg/sec)
       │
       └─── Return sandbox handle
            ├── run(code: string): Promise<any>
            ├── dispose(): void
            └── getMetrics(): SandboxMetrics
```

#### Sandbox Invariants

1. **No escape**: Plugins cannot break out of the vm context. The `vm` module's context
   isolation is the primary security boundary.
2. **Mediated require**: Only allowlisted modules are available through `require()`.
   Native modules (`fs`, `child_process`, `net`, etc.) are blocked unless the plugin
   has the corresponding capability AND trust level.
3. **Resource limits**: Each sandbox has configurable limits on heap size, CPU time,
   and IPC rate. Exceeding any limit triggers a sandbox violation event and may result
   in forced deactivation.
4. **Capability enforcement**: The `PluginAPI` proxy intercepts every API call and
   checks the plugin's declared capabilities before forwarding to the host service.
5. **Crash isolation**: If a plugin throws an unhandled exception or enters an infinite
   loop, the crash is contained within the sandbox. The host process is not affected.
   The `PluginManager` receives a sandbox violation event and can deactivate the plugin.
6. **Console proxy**: `console.log/warn/error` are proxied through the logging system
   with the plugin ID as a prefix. Console output is rate-limited (default: 50
   messages per second) to prevent log flooding.

#### Sandbox Metrics

```typescript
interface SandboxMetrics {
  heapUsedMb: number;           // Current heap usage
  heapMaxMb: number;            // Maximum allowed heap
  cpuPercent: number;           // CPU usage percentage (rolling 1s window)
  ipcMessagesPerSecond: number; // Current IPC rate
  ipcMessagesTotal: number;     // Lifetime IPC message count
  violations: number;           // Number of resource limit violations
  uptimeMs: number;             // Time since sandbox creation
}
```

### D. Plugin-Host Communication

All communication between plugins and the VibeCode host process occurs through a
typed IPC mechanism built on the `PluginAPI` proxy surface.

#### Communication Flow

```
  Plugin (sandbox)                  Host (main process)
  ────────────────                  ───────────────────
       │                                  │
       │  api.commands.execute("foo")     │
       │  ───────────────────────────►    │
       │  [PluginAPI proxy checks         │
       │   capability: commands.execute]  │
       │  [Serialize via structured clone]│
       │  [Rate limit check]              │
       │                                  │
       │                          PluginManager
       │                          routes to
       │                          CommandService
       │                                  │
       │  ◄───────────────────────────    │
       │  [Result serialized back]        │
       │  [Capability check on response]  │
       │                                  │
       │                                  │
       │  [Host-initiated event]          │
       │  ◄───────────────────────────    │
       │  api.onDidChangeActiveEditor()   │
       │  [Plugin has registered handler] │
       │  [Handler invoked in sandbox]    │
       │                                  │
```

#### Message Serialization

- All messages between plugin and host are serialized using the **structured clone
  algorithm** (same as Electron's IPC). This supports:
  - Primitive types (string, number, boolean, null, undefined)
  - Arrays and plain objects (no prototypes)
  - ArrayBuffer, TypedArray, DataView
  - Date, RegExp, Map, Set, Error
- **Not supported**: Functions, DOM nodes, class instances with methods, symbols.
- Plugins that attempt to send unsupported types receive a `SerializationError`.

#### Rate Limiting

- Each plugin has an IPC rate limit (default: 100 messages per second).
- Messages exceeding the rate limit are dropped and a `RateLimitError` is thrown in
  the plugin's sandbox.
- The rate limit is configurable per plugin via the `pluginIpcRateLimit` BootConfig
  field and can be overridden in the plugin's manifest (lower only).

#### Event Subscription Model

Plugins subscribe to host events through the API proxy:

```typescript
// In plugin activation function
export function activate(api: PluginAPI) {
  // Subscribe to editor events
  const disposable = api.workspace.onDidChangeActiveTextEditor((editor) => {
    api.telemetry.recordEvent('editorChange', { language: editor.languageId });
  });

  // Register a command
  api.commands.register('myPlugin.hello', () => {
    api.window.showInformationMessage('Hello from my plugin!');
  });

  // Return disposable for cleanup on deactivation
  return disposable;
}
```

---

## Startup Sequence

VibeCode's startup is divided into four phases, each with specific initialization
guarantees.

### Phase 1 — Kernel (eager, blocking)

Sequential initialization of all Kernel modules. This phase must complete before
anything else starts.

```
1. config.ts       → Load configuration hierarchy
2. logging.ts      → Initialize structured logger
3. ipc.ts          → Set up main↔renderer IPC channels
4. state.ts        → Create global reactive state tree
5. di.ts           → Register all Kernel services as singletons
6. lifecycle.ts    → Emit "kernel:ready" event
```

**Duration target:** < 50ms on reference hardware (M1 MacBook Pro, SSD).

### Phase 2 — Runtime Core (eager, blocking)

Initialization of eager Runtime modules required for the initial window.

```
7. editor.ts       → Create editor instance, load workspace
8. ai.ts           → Initialize AI service, warm up completion model
9. file-system.ts  → Mount workspace, start file watchers
```

**Duration target:** < 200ms on reference hardware.

### Phase 3 — Lazy-Ready (after app.ready, non-blocking)

Supervision and Plugin modules initialize after the application signals ready. These
are non-blocking — the user can begin interacting with the editor immediately.

```
10. health-monitor.ts       → Start health check loop
11. crash-recovery.ts       → Load recovery state, start auto-save
12. watchdog.ts             → Arm watchdog timers
13. metrics.ts              → Initialize metrics collectors
14. process-supervisor.ts   → Start process reaper

15. plugin-registry.ts      → Scan plugin directories, parse manifests
16. plugin-sandbox.ts       → Initialize sandbox pool
17. plugin-api.ts           → Create API proxy factories
18. plugin-manager.ts       → Load and activate onStartup plugins
```

**Plugin activation details:**
- `PluginRegistry.scan()` discovers all plugins in configured directories.
- `PluginManager.load()` creates sandbox contexts and validates capabilities for
  each discovered plugin.
- Plugins declaring `onStartup` in their activation events are activated immediately.
- Other plugins activate lazily on their declared events (`onLanguage`, `onView`,
  `onCommand`, `onFileSystem`, etc.).
- If no plugins declare `onStartup`, this phase completes in < 10ms.

**Duration target:** < 100ms (excluding plugin activation time).

### Phase 4 — Lazy-Idle (first idle callback, non-blocking)

Observability modules initialize during the first idle callback after app.ready.

```
19. telemetry.ts             → Initialize telemetry with configured sampling rate
20. tracing.ts               → Set up distributed tracing
21. error-tracking.ts        → Install error capture handlers
22. audit-log.ts             → Open audit log file, verify hash chain
23. performance-monitor.ts   → Start performance profiling
```

**Duration target:** < 30ms.

### Phase 4b — Lazy-Window (on first panel open, non-blocking)

Runtime modules that are not needed for the initial window load.

```
24. terminal.ts              → Initialize on first terminal panel open
25. search.ts                → Initialize on first search invocation
26. git.ts                   → Initialize on first git panel open
27. language.ts              → Initialize on first language service request
```

**Duration target:** < 100ms per module (on first access).

### Complete Startup Timeline

```
  0ms        50ms       250ms      app.ready              idle cb
  │           │           │           │                     │
  ├─ Kernel ──┤           │           │                     │
  │           ├─ Runtime ─┤           │                     │
  │           │  Core     │           │                     │
  │           │           ├─ window ──┤                     │
  │           │           │  visible  ├─ Lazy-Ready ───────┤
  │           │           │           │ (Supervision +       │
  │           │           │           │  Plugins)            ├─ Lazy-Idle ──
  │           │           │           │                     │  (Observability)
  │           │           │           │                     │
```

---

## Cross-Layer Import Rules

VibeCode enforces strict import boundaries to prevent architectural decay. These
rules are enforced by an ESLint custom rule (`no-cross-layer-import`) that runs as
part of CI.

### Allowed Import Directions

| From          | To               | Allowed | Notes                                  |
|---------------|------------------|---------|----------------------------------------|
| Runtime       | Kernel           | ✅      | Core dependency                        |
| Supervision   | Kernel           | ✅      | Core dependency                        |
| Observability | Kernel           | ✅      | Core dependency                        |
| Plugins       | Kernel           | ✅      | Access config and DI container only    |
| Plugins       | Plugins (same)   | ✅      | Internal group imports allowed         |
| Kernel        | (any upper)      | ❌      | Kernel never imports upper layers      |
| Runtime       | Supervision      | ❌      | No cross-imports                       |
| Runtime       | Observability    | ❌      | No cross-imports                       |
| Runtime       | Plugins          | ❌      | No cross-imports                       |
| Supervision   | Runtime          | ❌      | No cross-imports                       |
| Supervision   | Observability    | ❌      | No cross-imports                       |
| Supervision   | Plugins          | ❌      | No cross-imports                       |
| Observability | Runtime          | ❌      | No cross-imports                       |
| Observability | Supervision      | ❌      | No cross-imports                       |
| Observability | Plugins          | ❌      | No cross-imports                       |
| Plugins       | Runtime          | ❌      | Plugins access Runtime via DI only     |
| Plugins       | Supervision      | ❌      | Plugins access Supervision via DI only |
| Plugins       | Observability    | ❌      | Plugins access Observability via DI only|

### Cross-Layer Import Summary

- **5 base cross-layer imports** (Runtime→Kernel, Supervision→Kernel, Observability→Kernel,
  each importing config, logging, ipc, state, di).
- **2 plugin-to-kernel imports** (Plugins→Kernel: config, di). Plugin modules access
  other Kernel services (logging, ipc, state) through the DI container, not direct imports.
- **5 internal plugin imports** (same-group, not counted as cross-layer).
- **Total cross-layer imports: 17**

### Enforcement

```typescript
// .eslintrc.js — custom rule configuration
{
  "no-cross-layer-import": ["error", {
    "layers": ["kernel", "runtime", "supervision", "observability", "plugins"],
    "allowed": [
      ["runtime", "kernel"],
      ["supervision", "kernel"],
      ["observability", "kernel"],
      ["plugins", "kernel"],
      ["plugins", "plugins"]  // same-group
    ]
  }]
}
```

---

## DI Patterns

VibeCode uses a lightweight dependency injection container implemented in
`kernel/di.ts`. The container supports three registration patterns:

### 1. Singleton (eager)

```typescript
container.register<ConfigService>('config', {
  factory: () => new ConfigService(),
  lifecycle: 'singleton',
  priority: 'eager'
});
```

Created once at container initialization. Used by all Kernel modules.

### 2. Lazy Singleton

```typescript
container.register<TerminalService>('terminal', {
  factory: () => new TerminalService(container.resolve('config')),
  lifecycle: 'singleton',
  priority: 'lazy-window'
});
```

Created on first `resolve()` call. Used by lazy-window and lazy-ready modules.

### 3. Transient

```typescript
container.register<SearchSession>('searchSession', {
  factory: () => new SearchSession(container.resolve('search')),
  lifecycle: 'transient'
});
```

New instance on every `resolve()` call. Used for per-request objects.

### BootConfig Type

The `BootConfig` is the single source of truth for application initialization
parameters. It is populated by `kernel/config.ts` during Phase 1 and consumed by
all services through the DI container.

```typescript
interface BootConfig {
  // ─── Kernel ──────────────────────────────────────
  logLevel: 'trace' | 'debug' | 'info' | 'warn' | 'error';
  logFile: string;                 // Path to log file
  logRotationMb: number;           // Max log file size before rotation (default: 50)
  ipcTimeoutMs: number;            // IPC call timeout (default: 5000)
  statePersistenceIntervalMs: number; // State auto-save interval (default: 1000)

  // ─── Runtime ─────────────────────────────────────
  workspacePath: string;           // Initial workspace directory
  editorFontSize: number;          // Default font size (default: 14)
  editorFontFamily: string;        // Default font family
  editorTabSize: number;           // Default tab size (default: 2)
  aiModelEndpoint: string;         // AI model API endpoint
  aiModelApiKey: string;           // AI model API key
  aiMaxTokens: number;             // Max completion tokens (default: 2048)
  terminalShell: string;           // Default shell path
  terminalMaxInstances: number;    // Max terminal instances (default: 10)
  fileSystemWatchDebounceMs: number; // FS watcher debounce (default: 100)
  searchMaxResults: number;        // Max search results (default: 10000)
  gitAutoFetchIntervalMs: number;  // Auto-fetch interval (default: 180000)
  languageServerTimeoutMs: number; // LSP request timeout (default: 10000)

  // ─── Supervision ─────────────────────────────────
  healthCheckIntervalMs: number;   // Health check interval (default: 5000)
  crashRecoveryAutoSaveMs: number; // Auto-save interval (default: 30000)
  watchdogMainThresholdMs: number; // Main process watchdog (default: 30000)
  watchdogRendererThresholdMs: number; // Renderer watchdog (default: 10000)
  metricsAggregationIntervalMs: number; // Metrics interval (default: 10000)
  processReaperIntervalMs: number; // Zombie reaper interval (default: 60000)

  // ─── Observability ───────────────────────────────
  telemetrySamplingRate: number;   // 0.0–1.0 (default: 0.1)
  traceExportEndpoint: string;     // OpenTelemetry collector URL
  errorTrackingMaxStored: number;  // Max stored errors (default: 1000)
  auditLogPath: string;            // Path to audit log
  performanceSampleRate: number;   // Profiling sample rate (default: 0.01)

  // ─── Phase 8: Plugin System ──────────────────────
  pluginDirs: string[];            // Directories to scan for plugins
  enableSandbox: boolean;          // Whether to run plugins in sandbox (default: true)
  maxPluginMemoryMb: number;       // Per-plugin memory limit (default: 128)
  maxPluginCpuPercent: number;     // Per-plugin CPU limit (default: 25)
  pluginIpcRateLimit: number;      // Max IPC messages per second per plugin (default: 100)
}
```

### DI Resolution Order

The container resolves dependencies in topological order:

1. **Eager singletons** (Phase 1): config → logging → ipc → state → di → lifecycle
2. **Eager runtime** (Phase 2): editor → ai → file-system
3. **Lazy-ready** (Phase 3): supervision/* → plugins/*
4. **Lazy-idle** (Phase 4): observability/*
5. **Lazy-window** (Phase 4b): terminal → search → git → language

---

## Phase 7 — Performance Optimizations

Phase 7 introduced significant performance improvements through lazy initialization,
telemetry sampling, and resource optimization. These optimizations remain in effect
and are extended by the Phase 8 plugin system.

### Lazy Initialization

The most impactful Phase 7 change was splitting module initialization into four
groups (eager, lazy-ready, lazy-window, lazy-idle). This reduced perceived startup
time by ~60% on reference hardware.

**Before Phase 7 (all eager):**
```
Startup time: ~650ms
  Kernel:    50ms
  Runtime:   250ms (including terminal, git, search, language)
  Supervision: 120ms
  Observability: 230ms
```

**After Phase 7 (lazy groups):**
```
Perceived startup time: ~250ms (window visible)
  Phase 1 (Kernel):      50ms   ← blocking
  Phase 2 (Runtime core): 200ms ← blocking
  Phase 3 (Supervision):  80ms  ← non-blocking, after app.ready
  Phase 4 (Observability): 30ms ← non-blocking, idle callback
  Phase 4b (lazy-window): on-demand
```

### Telemetry Sampling

Telemetry uses statistical sampling to reduce overhead:

- Default sampling rate: 10% (1 in 10 events recorded)
- Critical events (errors, crashes) are always sampled at 100%
- Performance-sensitive paths (keystroke events, cursor movements) are sampled at 1%
- Sampling rate is configurable via `telemetrySamplingRate` in BootConfig

### Initialization Markers

Phase 7 added `performance.mark()` calls at key initialization boundaries:

```typescript
// Automatically emitted during startup
performance.mark('vibecode:kernel:ready');
performance.mark('vibecode:runtime:ready');
performance.mark('vibecode:app:ready');
performance.mark('vibecode:supervision:ready');
performance.mark('vibecode:observability:ready');
performance.mark('vibecode:plugins:ready');  // Phase 8 addition
performance.mark('vibecode:workspace:loaded');
```

These markers are consumed by `performance-monitor.ts` to generate startup flame
charts and detect initialization regressions in CI.

### Memory Optimization

- **Lazy module loading**: Modules in lazy groups are not loaded into memory until
  their first use. This reduces baseline memory by ~40MB.
- **State tree compaction**: The global state tree uses structural sharing to avoid
  duplicating unchanged subtrees.
- **Log rotation**: Logs rotate at 50MB by default, preventing unbounded disk usage.
- **IPC message pooling**: Frequently sent IPC messages (cursor position, scroll
  events) are batched and sent at 60fps instead of per-event.
- **Plugin sandbox memory**: Each plugin sandbox has a configurable memory limit
  (default: 128MB). Sandboxes exceeding their limit are force-deactivated.

### IPC Batching

High-frequency IPC messages are batched to reduce main↔renderer round-trips:

| Message Type         | Batch Interval | Max Batch Size |
|----------------------|----------------|----------------|
| Cursor position      | 16ms (60fps)   | 10             |
| Scroll events        | 16ms (60fps)   | 5              |
| File change events   | 100ms          | 50             |
| Diagnostics          | 500ms          | 100            |
| Plugin IPC           | 10ms           | 20             |

### Audit Log Flush

The audit log uses a double-buffer flush strategy to minimize I/O impact:

1. Write audit entries to an in-memory buffer (Buffer A).
2. When Buffer A reaches 1000 entries or 5 seconds elapse, swap to Buffer B.
3. Flush Buffer A to disk asynchronously.
4. When Buffer B is full, swap back and flush.

This ensures that audit logging never blocks the main event loop for more than
the time it takes to swap two buffer references (~1μs).

---

## Known Issues

### General

1. **Lazy-window module first-access latency**: The first time a lazy-window module
   (terminal, git, search, language) is accessed, there is a ~100ms delay. This is
   acceptable but noticeable on slower hardware. Potential fix: predictive pre-init
   based on workspace type.

2. **State tree persistence**: Large state trees (>1MB serialized) can cause
   micro-stutters during auto-save. Mitigation: incremental persistence (save only
   changed branches). Status: planned for Phase 9.

3. **IPC timeout propagation**: If an IPC call times out, the error is logged but
   the calling side may not receive the rejection if the renderer is unresponsive.
   Workaround: use the watchdog to detect and recover from unresponsive renderers.

4. **Audit log hash chain verification**: On startup, if the audit log is very large
   (>100MB), hash chain verification can take several seconds. Current mitigation:
   only verify the last 10000 entries. Full verification available as a CLI command.

### Phase 8 — Plugin-Specific Issues

5. **Plugin sandbox side-channel attacks**: The Node.js `vm` module does not prevent
   all side-channel attacks. Timing attacks (measuring operation duration) and shared
   resource contention (memory pressure, CPU cache) are not mitigated. Plugins with
   the `restricted` trust level should be reviewed carefully before installation.

6. **Hot reload resource leaks**: If a plugin does not properly clean up during its
   `deactivate` hook (e.g., leaving timers running, not disposing event listeners),
   hot-reloading that plugin will leak resources. The sandbox tracks timers and
   listeners created through the API proxy and attempts cleanup, but native
   constructs created inside the sandbox vm context may not be trackable. Workaround:
   force sandbox disposal and recreation on hot reload (current behavior).

7. **Plugin activation storms**: Plugin activation events are not rate-limited. A
   misconfigured plugin that declares `onLanguage:*` (all languages) could cause an
   activation storm if multiple files are opened simultaneously. Mitigation: the
   `PluginManager` serializes activation per plugin, so at most one activation is in
   progress per plugin at any time. However, many plugins could be activating
   simultaneously. Potential fix: global activation concurrency limit (planned for
   Phase 9).

8. **No cross-plugin communication**: Plugin API v1 does not support direct
   cross-plugin communication. Plugins that need to interact must do so through
   shared services in the DI container (e.g., both plugins register commands that
   call the same service). This is a deliberate design choice to prevent tight
   coupling between plugins, but it limits some integration scenarios. Cross-plugin
   messaging is planned for Phase 9.

9. **Sandbox require() allowlist is static**: The list of Node.js modules available
   through the sandbox's mediated `require()` is currently hardcoded. This means new
   Node.js built-in modules will not be available until the allowlist is updated.
   Potential fix: configurable allowlist in BootConfig (planned for Phase 9).

10. **Plugin manifest schema versioning**: The current plugin manifest schema
    (`vibecode-plugin.json`) does not have a version field. As the plugin API evolves,
    this will make backward compatibility difficult. A `schemaVersion` field will be
    added in Phase 9.

---

## Phase History

| Phase | Name                          | Date       | Key Changes                                                                                    |
|-------|-------------------------------|------------|------------------------------------------------------------------------------------------------|
| 1     | Foundation                    | 2024-06-15 | Initial 6-module Kernel layer: config, logging, ipc, state, di, lifecycle                      |
| 2     | Runtime Expansion             | 2024-08-01 | Added 7 Runtime modules: editor, ai, terminal, file-system, search, git, language              |
| 3     | Supervision                   | 2024-10-01 | Added 5 Supervision modules: health-monitor, crash-recovery, watchdog, metrics, process-supervisor |
| 4     | Observability                 | 2024-12-01 | Added 5 Observability modules: telemetry, tracing, error-tracking, audit-log, performance-monitor |
| 5     | DI Refactor                   | 2025-01-15 | Replaced ad-hoc service resolution with formal DI container; introduced BootConfig type        |
| 6     | Security Hardening            | 2025-03-01 | Added IPC message validation, audit log hash chaining, state tree access control               |
| 7     | Performance Optimizations     | 2025-04-15 | Lazy initialization groups, telemetry sampling, IPC batching, memory optimization, init markers |
| 8     | Plugin Architecture           | 2025-05-26 | Added 4 Plugin modules: plugin-manager, plugin-sandbox, plugin-api, plugin-registry. Lifecycle state machine, capability-gated API, vm sandbox isolation, typed IPC |

---

## Appendix A — Module Inventory

Complete list of all 27 modules with their layer, init priority, and primary
responsibility.

| #  | Layer         | Module                   | Init Priority | Responsibility                                    |
|----|---------------|--------------------------|---------------|---------------------------------------------------|
| 1  | Kernel        | config.ts                | eager         | Hierarchical configuration                        |
| 2  | Kernel        | logging.ts               | eager         | Structured logging                                |
| 3  | Kernel        | ipc.ts                   | eager         | Type-safe IPC                                     |
| 4  | Kernel        | state.ts                 | eager         | Global reactive state                             |
| 5  | Kernel        | di.ts                    | eager         | Dependency injection container                    |
| 6  | Kernel        | lifecycle.ts             | eager         | Application lifecycle management                  |
| 7  | Runtime       | editor.ts                | eager         | Code editor orchestration                         |
| 8  | Runtime       | ai.ts                    | eager         | AI integration                                    |
| 9  | Runtime       | terminal.ts              | lazy-window   | Integrated terminal                               |
| 10 | Runtime       | file-system.ts           | eager         | Virtual file system                               |
| 11 | Runtime       | search.ts                | lazy-window   | Full-text search                                  |
| 12 | Runtime       | git.ts                   | lazy-window   | Git integration                                   |
| 13 | Runtime       | language.ts              | lazy-window   | Language Server Protocol                          |
| 14 | Supervision   | health-monitor.ts        | lazy-ready    | Health checks                                     |
| 15 | Supervision   | crash-recovery.ts        | lazy-ready    | Crash recovery                                    |
| 16 | Supervision   | watchdog.ts              | lazy-ready    | Watchdog timers                                   |
| 17 | Supervision   | metrics.ts               | lazy-ready    | Internal metrics                                  |
| 18 | Supervision   | process-supervisor.ts    | lazy-ready    | Process lifecycle management                      |
| 19 | Observability | telemetry.ts             | lazy-idle     | Usage telemetry                                   |
| 20 | Observability | tracing.ts               | lazy-idle     | Distributed tracing                               |
| 21 | Observability | error-tracking.ts        | lazy-idle     | Error capture and reporting                       |
| 22 | Observability | audit-log.ts             | lazy-idle     | Security audit trail                              |
| 23 | Observability | performance-monitor.ts   | lazy-idle     | Performance profiling                             |
| 24 | Plugins       | plugin-manager.ts        | lazy-ready    | Plugin lifecycle management                       |
| 25 | Plugins       | plugin-sandbox.ts        | lazy-ready    | VM sandbox isolation                              |
| 26 | Plugins       | plugin-api.ts            | lazy-ready    | Typed API proxy surface                           |
| 27 | Plugins       | plugin-registry.ts       | lazy-ready    | Manifest and capability registry                  |

---

## Appendix B — Plugin Manifest Schema

```typescript
interface VibecodePluginManifest {
  /** Unique plugin identifier in reverse-DNS format */
  id: string;

  /** Human-readable plugin name */
  name: string;

  /** Plugin version (semver) */
  version: string;

  /** Plugin description */
  description: string;

  /** Author information */
  author: {
    name: string;
    email?: string;
    url?: string;
  };

  /** Entry point relative to plugin directory */
  main: string;

  /** Minimum VibeCode version required (semver range) */
  engines: {
    vibecode: string;
  };

  /** Requested trust level */
  trustLevel: 'standard' | 'trusted' | 'restricted';

  /** Declared capabilities */
  capabilities: {
    fileSystem?: ('read' | 'write' | 'watch')[];
    ipc?: ('sendMessage' | 'onMessage')[];
    commands?: ('register' | 'execute')[];
    telemetry?: ('recordEvent')[];
    ui?: ('registerPanel' | 'registerStatusBarItem')[];
    network?: ('fetch')[];
    process?: ('spawn')[];
  };

  /** Activation events that trigger lazy loading */
  activationEvents: ActivationEvent[];

  /** Plugin contributions (commands, views, etc.) */
  contributes?: {
    commands?: CommandContribution[];
    views?: ViewContribution[];
    statusBarItems?: StatusBarItemContribution[];
    languages?: LanguageContribution[];
  };
}

type ActivationEvent =
  | 'onStartup'                                    // Activate on app startup
  | `onLanguage:${string}`                         // Activate when a language is opened
  | `onView:${string}`                             // Activate when a view is opened
  | `onCommand:${string}`                          // Activate when a command is invoked
  | `onFileSystem:${string}`;                      // Activate when a filesystem scheme is accessed

interface CommandContribution {
  command: string;    // Full command ID (namespaced)
  title: string;     // Display title
  category?: string; // Command palette category
}

interface ViewContribution {
  id: string;        // View identifier
  label: string;     // Display label
  location: 'sidebar' | 'panel' | 'editor';
}

interface StatusBarItemContribution {
  id: string;        // Status bar item identifier
  alignment: 'left' | 'right';
  priority: number;  // Higher = closer to edge
}

interface LanguageContribution {
  id: string;              // Language identifier
  extensions: string[];    // File extensions
  aliases?: string[];      // Language aliases
}
```

---

## Appendix C — Plugin API Reference (v1)

This is the complete typed API surface available to plugins through the `PluginAPI`
proxy.

```typescript
interface PluginAPI {
  /** File system operations (requires trusted trust level) */
  readonly fs: {
    read(path: string): Promise<string>;
    write(path: string, content: string): Promise<void>;
    watch(path: string, callback: (event: FsWatchEvent) => void): Disposable;
    exists(path: string): Promise<boolean>;
  };

  /** Inter-process communication (standard trust level) */
  readonly ipc: {
    sendMessage(channel: string, data: unknown): void;
    onMessage(channel: string, handler: (data: unknown) => void): Disposable;
  };

  /** Command registration and execution (standard trust level) */
  readonly commands: {
    register(command: string, handler: (...args: any[]) => any): Disposable;
    execute<T = any>(command: string, ...args: any[]): Promise<T>;
  };

  /** Telemetry recording (standard trust level) */
  readonly telemetry: {
    recordEvent(name: string, properties?: Record<string, unknown>): void;
  };

  /** UI contributions (standard trust level) */
  readonly window: {
    showInformationMessage(message: string): Promise<void>;
    showWarningMessage(message: string): Promise<void>;
    showErrorMessage(message: string): Promise<void>;
    registerStatusBarItem(item: StatusBarItemContribution): Disposable;
  };

  /** Workspace information (standard trust level) */
  readonly workspace: {
    onDidChangeActiveTextEditor: Event<TextEditor>;
    onDidChangeTextDocument: Event<TextDocumentChangeEvent>;
    getActiveTextEditor(): TextEditor | undefined;
    getTextDocuments(): TextDocument[];
  };

  /** Network access (requires trusted trust level) */
  readonly network: {
    fetch(url: string, init?: FetchInit): Promise<FetchResponse>;
  };

  /** Process spawning (requires restricted trust level) */
  readonly process: {
    spawn(command: string, args?: string[], options?: SpawnOptions): Promise<SpawnResult>;
  };
}

interface Disposable {
  dispose(): void;
}

interface Event<T> {
  (listener: (e: T) => any): Disposable;
}
```

---

## Appendix D — Resource Limits Reference

Default resource limits for plugin sandboxes. All values are configurable via
BootConfig.

| Resource                  | Default Limit | BootConfig Field           | Notes                          |
|---------------------------|---------------|----------------------------|--------------------------------|
| Max heap size             | 128 MB        | maxPluginMemoryMb          | Per sandbox                    |
| Max CPU usage             | 25%           | maxPluginCpuPercent        | Rolling 100ms window           |
| IPC rate limit            | 100 msg/sec   | pluginIpcRateLimit         | Per sandbox                    |
| Console output rate       | 50 msg/sec    | (hardcoded)                | Prevents log flooding          |
| Max concurrent plugins    | unlimited     | (no limit)                 | Memory-bounded in practice     |
| Activation timeout        | 5 seconds     | (hardcoded)                | Per plugin activation          |
| Deactivation timeout      | 5 seconds     | (hardcoded)                | Per plugin deactivation        |
| Max fetch response size   | 10 MB         | (hardcoded)                | Per network request            |
| Max spawn output size     | 1 MB          | (hardcoded)                | Per process spawn              |
| Max spawn duration        | 30 seconds    | (hardcoded)                | Per process spawn              |
| Max plugin directory size | 50 MB         | (hardcoded)                | Total plugin package size      |

---

*End of Architecture Overview v10.0*
