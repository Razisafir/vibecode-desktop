# System Philosophy — v12.0 FINAL

**Phase 10 — Release Documentation (FINAL)**
**Last updated:** 2025-05-28

---

> "The architecture of a system is the embodiment of the values of the people who built it."
> Every line of code in VibeCode Desktop IDE reflects a decision — not just about what the system does,
> but about what the system *is*. This document captures those decisions, the reasoning behind them,
> and the principles that guard against drift. It is the constitutional document of the codebase.

---

## Table of Contents

1. [Core Principles](#1-core-principles)
2. [Type Safety — Deep Dive](#2-type-safety--deep-dive)
3. [Performance as an Architectural Concern — Deep Dive](#3-performance-as-an-architectural-concern--deep-dive)
4. [The Plugin Paradox — Extensibility AND Security](#4-the-plugin-paradox--extensibility-and-security)
5. [The Multi-Window Challenge — Multiplicity AND Coherence](#5-the-multi-window-challenge--multiplicity-and-coherence)
6. [Dependency Inversion — The tray.ts Case Study](#6-dependency-inversion--the-trayts-case-study)
7. [Composition Over Inheritance — Pattern Reference](#7-composition-over-inheritance--pattern-reference)
8. [Single Source of Truth — kernel/types.ts](#8-single-source-of-truth--kerneltypsts)
9. [Measurement and Observability](#9-measurement-and-observability)
10. [Phase History](#10-phase-history)
11. [Principle #12: Ship When Ready, Not When Scheduled](#12-principle-12-ship-when-ready-not-when-scheduled)
12. [From Monolith to Platform — The 10-Phase Transformation](#12-from-monolith-to-platform--the-10-phase-transformation)

---

## 1. Core Principles

These twelve principles are non-negotiable. They are not aspirations — they are constraints.
Every architectural decision, every code review, every design document must be evaluated against them.
If a proposal violates a principle, the proposal changes, not the principle.

---

### Principle #1: The Kernel Is Sovereign

The kernel (`kernel/`) is the sovereign authority of the application. It owns the state machine, it defines the lifecycle, and it adjudicates all transitions. No other module may transition application state independently. The kernel does not ask for permission — it *is* the permission.

This means:
- The kernel does not import from any module outside `kernel/` and `kernel/types.ts`.
- All state transitions flow through `kernel/state.ts`.
- The kernel exposes a minimal, typed public surface. Internal helpers are never exported.
- If you find yourself calling `setState` from outside the kernel, you have violated this principle.

The sovereignty of the kernel is not authoritarian — it is architectural. Centralizing state transitions eliminates an entire class of race conditions, makes the application deterministic, and makes debugging tractable. When every state change passes through a single chokepoint, the system becomes observable by construction.

---

### Principle #2: Types Are the Architecture

In VibeCode, the type system is not documentation — it is the architecture itself. If a relationship between modules cannot be expressed in types, it does not exist in the architecture. If a constraint cannot be enforced at compile time, it must be enforced at runtime with an explicit guard that makes the constraint visible and testable.

This means:
- All cross-module communication is typed through `kernel/types.ts`.
- No `any`, no `@ts-ignore`, no type assertions except in explicitly marked escape hatches.
- Type narrowing is preferred over runtime checks, but runtime checks are mandatory at system boundaries (IPC, plugin API, user input).
- The type system encodes invariants. If the compiler cannot prove an invariant, a runtime assertion must.

The philosophical commitment here is that types are a communication medium — between developers, between modules, and between the present and the future. A type that accurately describes a module's contract is worth more than a thousand lines of documentation, because the compiler enforces it on every build.

---

### Principle #3: State Is a State Machine

Application state is not a bag of booleans. It is a finite state machine with defined transitions, defined guards, and defined side effects. Every state the application can be in is enumerated in `AppState`. Every valid transition between those states is enumerated in the transition table. Every invalid transition is rejected with a descriptive error.

This means:
- `AppState` is an enum, not a string union. The distinction matters: an enum is closed for extension without explicit modification; a string union is open to typos and drift.
- Transitions are defined in a transition map: `{ [from]: Set<to> }`. This is a static, auditable, testable artifact.
- Transition guards are pure functions. They inspect state but do not mutate it.
- Side effects of transitions are declared, not emergent. When the application transitions from `READY` to `RUNNING`, the side effects (starting the language server, activating plugins, initializing the terminal) are explicit and ordered.

The state machine is the skeleton of the application. Every feature hangs off a state, and every user-visible behavior corresponds to a transition. If you cannot map a feature to a state and a transition, the feature does not belong in the kernel.

---

### Principle #4: IPC Is a Contract, Not a Pipe

Inter-process communication between the main process and the renderer process is not "just sending messages." It is a contract with types, validation, and versioning. Every IPC channel has a typed request type, a typed response type, and a typed error type. The sender must construct a valid request; the receiver must validate it; both must handle the error.

This means:
- IPC handlers are generated from type definitions, not hand-written.
- Every IPC channel is registered in a central registry with its types.
- Validation happens at the boundary — the main process does not trust the renderer, and the renderer does not trust the main process.
- IPC channels are versioned. A channel that changes its contract gets a new name. Old channels are deprecated, not mutated.

The pipe metaphor suggests that data flows freely. The contract metaphor suggests that every exchange is governed by a mutual agreement. Contracts are rigid by design — they prevent misunderstanding. When the main process receives an IPC message, it knows exactly what shape the data should be in, and it rejects anything that does not conform.

---

### Principle #5: Performance Is a Feature, Not a Metric

Performance is not something you measure after the fact and then optimize. Performance is a feature that is designed in from the start, with budgets, with contracts, and with enforcement. Every operation has a budget. Every budget is measurable. Every violation is a bug.

This means:
- Startup time has a budget (currently 2 seconds cold, 500ms warm).
- Every IPC round-trip has a budget (currently 16ms for synchronous, 100ms for asynchronous).
- Every render frame has a budget (16.67ms at 60fps).
- Budgets are enforced in CI. A regression in a budget is a failing test.

The philosophical position here is that performance is respect. Respect for the user's time, respect for the user's hardware, and respect for the user's attention. A slow application does not just waste time — it breaks flow, it breaks trust, and it breaks the implicit contract between the tool and the maker.

---

### Principle #6: Errors Are Data

Errors are not exceptional. They are a category of data that the system must handle with the same rigor and structure as success data. An error is a value with a type, a code, a message, and a context. It is not a string thrown into the void.

This means:
- Every error is an instance of a typed error class that extends `VibeCodeError`.
- Error codes are namespaced by module: `KERNEL_001`, `IPC_042`, `PLUGIN_107`.
- Errors carry context — not just "what went wrong" but "what was the system doing when it went wrong."
- Errors are never swallowed silently. Every catch block either re-throws, logs, or explicitly acknowledges the suppression with a comment explaining why.

The philosophical foundation is that errors are the primary communication channel between a running system and its developers. An error that is structured, searchable, and contextual is an error that can be diagnosed. An error that is a string is an error that will be ignored.

---

### Principle #7: The Filesystem Is a Database

The project directory is not a bag of files. It is a structured database with schemas, indexes, and queries. The file watcher is the query engine. The file index is the materialized view. The `.vibecode/` directory is the transaction log.

This means:
- File operations are transactional where possible. A file write that fails partway through does not leave a corrupt file.
- The file watcher is the source of truth for file state. Polling is forbidden.
- The file index is a derived view that can always be reconstructed from the filesystem. It is a cache, not a source.
- File metadata (git status, language, type) is indexed and queryable.

The filesystem-as-database metaphor reshapes how we think about file operations. A "save" is not writing bytes to disk — it is committing a transaction. A "rename" is not changing a label — it is updating an index entry. A "delete" is not removing data — it is tombstoning a record. Each of these operations has semantics that go beyond the POSIX API, and our abstractions must capture those semantics.

---

### Principle #8: The UI Is a Projection

The user interface is not the application. It is a projection of the application's state onto a screen. The UI does not own state — it borrows it. The UI does not perform actions — it dispatches intents. The UI does not make decisions — it renders outcomes.

This means:
- UI components are pure functions of state. Given the same state, they produce the same output.
- Side effects in the UI are confined to event handlers, which dispatch intents to the kernel.
- The UI does not have "loading states" that are independent of the kernel state. If the kernel says `LOADING`, the UI renders a loading indicator. If the kernel says `READY`, the UI renders the workspace. The UI does not invent its own states.
- UI state that is purely presentational (collapsed panels, scroll positions) is local and ephemeral. It is never persisted, never synced, and never affects application logic.

The projection metaphor is borrowed from relational algebra. Just as a SQL view is a derived, non-materialized projection of table data, the UI is a derived, non-materialized projection of application state. The projection can be optimized (memoization, virtual scrolling), but it cannot invent data that does not exist in the source.

---

### Principle #9: Observability Is Not Optional

A system that cannot be observed cannot be debugged, cannot be optimized, and cannot be trusted. Every significant operation in VibeCode is instrumented with structured logs, metrics, and traces. Instrumentation is not a post-deployment activity — it is a first-class design concern.

This means:
- Every state transition is logged with the transition name, the previous state, and the timestamp.
- Every IPC call is traced with the channel name, the duration, and the outcome.
- Every error is logged with its full context, not just its message.
- Telemetry is sampled, not exhaustive. 100% of errors are logged; 1% of successful operations are logged.
- Logs are structured (JSON), not unstructured (free-text). Structured logs are searchable, aggregatable, and machine-parseable.

The philosophical position is that observability is a form of honesty. An observable system is one that tells the truth about what it is doing, even when the truth is uncomfortable. An unobservable system is one that can hide its failures, its inefficiencies, and its bugs behind a wall of silence. We choose honesty.

---

### Principle #10: Extensibility Through Isolation

Plugins extend the platform but never compromise stability. The plugin system is designed so that any plugin — no matter how poorly written or malicious — can be deactivated without affecting the host or other plugins. This is achieved through three mechanisms: sandboxed execution (the plugin cannot access host memory or APIs except through the typed proxy), capability gating (every API call is checked against the plugin's declared and approved capabilities), and resource limiting (CPU, memory, and IPC rates are bounded per plugin). The isolation contract is asymmetric: the host can always observe and control a plugin, but a plugin can never observe or control the host beyond its declared capabilities.

This principle means that extensibility and stability are not in tension — they are mutually reinforcing. A stable platform attracts more plugin developers because they can trust that the platform will not break under their feet. A rich plugin ecosystem makes the platform more valuable, which justifies the investment in stability. The architecture must never sacrifice isolation for convenience, because convenience for one plugin developer today becomes a security vulnerability for every user tomorrow.

The deeper implication is architectural: isolation is not a feature of the plugin system — it is the *organizing principle* of the plugin system. Every design decision about plugins starts with the question "how does this preserve isolation?" and only then asks "how does this enable functionality?" The order matters. Functionality without isolation is a security hole. Isolation without functionality is a prison. We seek both, and we achieve both by making isolation the foundation and functionality the superstructure.

---

### Principle #11: Windows as Isolated Workspaces

Each window is an independent workspace with shared identity. Windows share global concerns (settings, theme, keybindings, plugin registry) but maintain independent state (open files, cursor positions, layout, terminal instances). A crash in one window must not corrupt the state of another window. A change to global state in one window must be reflected in all windows. This dual nature — independent operation with shared identity — is the defining architectural constraint of the multi-window system.

This means:
- Window-scoped state is isolated: each window maintains its own open files, cursors, layout, and terminal instances. These are stored in WindowSession and never cross window boundaries.
- Global state is synchronized: settings, theme, keybindings, and plugin registry are shared across all windows. Changes propagate via IpcRouter broadcast.
- Crash boundaries are per-window: if a renderer process crashes, only that window is affected. The WindowManager can recreate the window from its persisted session while other windows continue operating normally.
- The maximum window count is bounded and enforced: the WindowManager rejects window creation requests beyond the configured limit (default: 10). Each renderer consumes ~50-100MB, and unbounded window creation would degrade performance and risk out-of-memory conditions.
- Shutdown is ordered and deterministic: secondary windows close first, then panels, then dialogs, then the main window. This ordering ensures user data is preserved as long as possible.

The philosophical commitment is that workspace multiplicity must not compromise workspace integrity. Adding a second window should not make the first window less reliable, less responsive, or less secure. Each window is a first-class citizen that happens to share global identity with other windows. The architecture must never allow a misbehaving window to destabilize the entire application, just as the plugin architecture must never allow a misbehaving plugin to compromise the host.

The deeper implication is that isolation and coherence are not opposing forces — they are complementary constraints. Isolation ensures that each window can fail independently. Coherence ensures that global state changes are consistently applied. The architecture achieves both by making the isolation boundary explicit (window-scoped state) and the coherence mechanism explicit (IpcRouter broadcast with debouncing).

---

### Principle #12: Ship When Ready, Not When Scheduled

A release is ready when it meets every quality gate, not when the calendar says it is due. Release readiness is a gate, not a date. Shipping a release that fails a quality gate is a betrayal of the user's trust — it says that schedule matters more than quality, that deadlines matter more than correctness, and that the calendar matters more than the code.

This means:
- Every release must pass all 10 gate criteria: type safety, lint, import wall, unit tests, integration tests, brand audit, dependency audit, coverage, smoke test, and performance benchmark.
- No gate may be waived for schedule reasons. If a gate fails, the release is blocked until the issue is resolved. Period.
- The `check-release-readiness` script is the single authority on release readiness. No human override, no "I know it's fine," no "we'll fix it in a patch."
- Auto-update channels (stable, beta, nightly) give users control over their risk tolerance. Users who want reliability choose stable. Users who want features choose beta. Users who want bleeding edge choose nightly. The architecture respects each choice.

The philosophical commitment is that quality is not negotiable. A desktop application runs on the user's machine, in the user's workspace, with the user's files. A regression in VibeCode can destroy the user's work, waste the user's time, or break the user's trust. The only way to prevent regressions is to enforce quality gates that are objective, automated, and non-negotiable. The calendar is a suggestion. The gate is a law.

The deeper implication is that release automation is not a convenience — it is a principle enforcement mechanism. By making the release gate a script rather than a human decision, we remove the temptation to waive a gate "just this once." Scripts do not have deadlines. Scripts do not feel pressure. Scripts do not compromise. And that is exactly how it should be.

---

## 2. Type Safety — Deep Dive

Type safety in VibeCode is not a gradient — it is a binary. Either the type system enforces a constraint, or a runtime guard does. There is no third option. "We trust the developer" is not a constraint; it is an abdication of responsibility.

### 2.1 The Type Hierarchy

The type hierarchy in `kernel/types.ts` is the constitution of the codebase. It defines the vocabulary that all modules share. Just as a natural language's grammar constrains what can be said (and therefore what can be thought), the type hierarchy constrains what can be expressed (and therefore what can be built).

```
kernel/types.ts
├── AppState                    // Application lifecycle states
├── AppEvent                    // Events that trigger state transitions
├── TransitionMap               // Legal state transitions
├── IpcChannel                  // Typed IPC channel definitions
├── VibeCodeError               // Base error class with codes
├── PluginState                 // Plugin lifecycle state enum
├── PluginManifest              // Plugin manifest schema type
├── PluginCapability            // Capability identifier type
├── TrustLevel                  // Plugin trust classification
├── PluginAPIv1                 // Plugin API surface contract
├── ResourceLimits              // Per-plugin resource constraints
├── ContributionPoint           // Declarative UI contribution type
├── WindowState                 // Window lifecycle state enum
├── WindowRole                  // Window role classification
├── WindowId                    // Branded window identifier
├── EnrichedIpcMessage          // IPC message with window context
├── WindowSessionState          // Per-window persisted state
├── ReleaseChannel             // Auto-update channel type
├── ReleaseGateResult          // Release gate check outcome
├── BuildTarget                // Platform build configuration
├── CrashReport                // Structured crash report envelope
├── TelemetryEvent             // Privacy-filtered telemetry event
└── ... (module-specific types)
```

### 2.2 Compile-Time vs. Runtime

The type system operates at two levels:

1. **Compile-time types** enforce invariants within a single process. The compiler proves that a function receives arguments of the correct shape, that a state transition is legal, and that an error is handled.

2. **Runtime type guards** enforce invariants at process boundaries. IPC messages, plugin API calls, and user input are validated at the boundary because the compiler cannot guarantee what the other side sends.

The boundary between compile-time and runtime is the boundary between trust and verification. Within a process, we trust the compiler. Across a process boundary, we trust nothing and verify everything.

### 2.3 Discriminated Unions

State types use discriminated unions to make illegal states unrepresentable:

```typescript
type AppState =
  | { phase: 'INITIALIZING'; progress: number }
  | { phase: 'READY'; workspace: WorkspaceInfo }
  | { phase: 'RUNNING'; workspace: WorkspaceInfo; activeEditor: EditorId }
  | { phase: 'SHUTTING_DOWN'; reason: ShutdownReason };
```

This pattern eliminates an entire class of bugs: the "state A's data is present but state is B" bug. If the phase is `INITIALIZING`, the `workspace` field does not exist — the compiler enforces this. No null checks, no optional chaining, no defensive coding. The type does the work.

### 2.4 Branded Types for Domain Safety

Primitive types are dangerous because they allow meaningless operations. A `string` can be concatenated, sliced, and uppercased — but a `PluginId` should not be. A `number` can be added, multiplied, and divided — but a `TimestampMs` should not be. Branded types prevent these operations:

```typescript
type PluginId = string & { __brand: 'PluginId' };
type TimestampMs = number & { __brand: 'TimestampMs' };
type IpcChannelName = string & { __brand: 'IpcChannelName' };
```

The brand is a phantom type — it exists only at compile time and is erased at runtime. But during development, it prevents a `PluginId` from being passed where a `FilePath` is expected, even though both are strings at runtime. This is the type system doing the work that discipline alone cannot sustain.

### 2.5 Phase 8 Extensions: Plugin Type Safety

The Phase 8 plugin architecture extends the type safety philosophy into the plugin boundary:

- **Plugin manifests are validated against a JSON schema at load time.** The manifest is the first piece of data the host receives from a plugin, and it is treated with the same skepticism as any external input. Schema validation catches structural errors (missing fields, wrong types) before the plugin is loaded. Semantic validation (conflicting capabilities, invalid contribution points) is performed by the registry after schema validation passes.

- **Plugin API proxy performs runtime type checking on all cross-boundary calls.** Every call from a plugin to the host passes through the `PluginAPIProxy`, which validates the arguments against the expected types. This is not redundant with TypeScript — the plugin code is not compiled by the host, and a malicious or buggy plugin can send any shape of data. The proxy is the runtime type guard at the plugin boundary.

- **PluginState enum is enforced by the lifecycle state machine — invalid transitions are rejected.** Just as `AppState` is a state machine, `PluginState` is a state machine. A plugin cannot skip from `discovered` to `activated`; it must pass through `resolved` and `enabling`. The state machine rejects invalid transitions at runtime, and the types make the valid transitions visible at compile time.

- **Trust levels are type-level constraints that flow through the capability system.** A `TrustLevel` is not just a string — it determines which capabilities a plugin can request without user consent. The type system encodes the relationship between trust level and capability level, so that a plugin with `standard` trust cannot access `trusted` capabilities without an explicit consent flow.

---

## 3. Performance as an Architectural Concern — Deep Dive

Performance in VibeCode is not an optimization problem — it is a design problem. The question is not "how do we make this fast?" but "how do we design this so that it is never slow?" The difference is profound. Optimization makes a slow thing faster. Design makes the thing fast by construction.

### 3.1 Performance Budgets

Every operation has a budget. A budget is not a suggestion — it is a contract. Violating a budget is a bug, and like all bugs, it must be fixed before merge.

| Operation | Budget | Enforcement |
|-----------|--------|-------------|
| Cold startup | 2s | CI benchmark |
| Warm startup | 500ms | CI benchmark |
| State transition | 16ms | Runtime telemetry |
| IPC round-trip (sync) | 16ms | Runtime telemetry |
| IPC round-trip (async) | 100ms | Runtime telemetry |
| Render frame | 16.67ms | Runtime telemetry |
| File index update | 50ms | Runtime telemetry |
| Plugin activation | 500ms | Runtime telemetry |

These budgets are not arbitrary. They are derived from human perception thresholds. A 16ms delay is one frame at 60fps — below this threshold, the user perceives the response as instantaneous. A 100ms delay is the threshold of perceived responsiveness — below this, the user feels the system is reacting; above it, the user feels the system is processing. A 2-second startup is the maximum acceptable delay before the user starts wondering if the application is broken.

### 3.2 The Cold Start Sequence

The cold start sequence is the most performance-sensitive path in the application. Every millisecond matters because the user is waiting — not working, just waiting.

```
1. Main process boots                ── 50ms budget
2. Kernel initializes                ── 100ms budget
3. State machine enters INITIALIZING ── 1ms budget
4. Configuration loads               ── 50ms budget
5. Plugin registry scans             ── 100ms budget (non-blocking)
6. Workspace opens                   ── 200ms budget
7. File index builds                 ── 300ms budget (incremental)
8. State machine enters READY        ── 1ms budget
9. Renderer paints first frame       ── 100ms budget
                                    ──────────
                            Total:   ~900ms (leaving slack)
```

Each step in this sequence has a budget. If any step exceeds its budget, the system does not fail — but the violation is logged, tracked, and surfaced in the development dashboard. Persistent budget violations are architectural problems, not tuning problems.

### 3.3 Lazy Initialization

Not everything needs to be ready at startup. The principle of lazy initialization says: do not create a resource until it is needed, and release it when it is no longer needed. This applies to:

- **Language servers**: Started when a file of the relevant language is opened, stopped when no files of that language are open for 5 minutes.
- **Terminal sessions**: Created when the user opens a terminal, destroyed when the user closes it.
- **Search index**: Built when the user first searches, updated incrementally thereafter.
- **Plugin activation**: Triggered by contribution point match, not by startup.

Lazy initialization is not laziness — it is discipline. It is the discipline to distinguish between "must be ready" and "can be ready." Everything in the "can be ready" category is lazy. Only "must be ready" items run at startup.

### 3.4 Incremental Processing

When an operation is too large to fit within a budget, the solution is not to make the operation faster — it is to make the operation smaller. Incremental processing breaks large operations into small chunks that each fit within a budget:

- **File indexing**: The initial index is built incrementally, processing 100 files per tick. The UI is interactive during indexing.
- **Syntax highlighting**: Tokenization is incremental. Only visible lines are tokenized; off-screen lines are tokenized on demand.
- **Search**: Results are streamed. The first 50 results appear within the budget; additional results stream in as they are found.

Incremental processing is the architectural expression of a simple truth: the user does not need all the results immediately — they need some results immediately. Giving them the most important results first is better than giving them all results eventually.

### 3.5 Phase 8 Extensions: Plugin Performance

The Phase 8 plugin architecture introduces new performance concerns and resolves them architecturally:

- **Plugin activation is a lazy-ready operation — plugins do not block startup.** A plugin is not activated at application startup; it is activated when a contribution point matches (e.g., a file is opened that matches the plugin's `onLanguage` contribution, or a command the plugin registers is invoked). This means that adding 100 plugins to the system does not add 100 plugins' worth of startup time. The cost of a plugin is deferred until the moment the user needs it.

- **Plugin capability checks are O(1) — no dynamic lookup, just a Set membership test.** Every API call from a plugin goes through a capability check. If this check were O(n) (e.g., scanning a list of capabilities), it would become a bottleneck for plugins that make many API calls. By using a `Set<string>`, the check is O(1) regardless of how many capabilities a plugin has. This is a small decision with large consequences: it means that capability gating does not impose a performance tax on plugin API calls.

- **Plugin sandbox creation is amortized — the vm context is pre-warmed.** Creating a new `vm.Context` for each plugin activation would be expensive. Instead, the sandbox pool pre-creates a set of contexts with the mediated globals already set up. When a plugin is activated, a pre-warmed context is taken from the pool and customized with the plugin's specific API proxy. When the plugin is deactivated, the context is reset and returned to the pool. This amortizes the creation cost across multiple activations.

- **Plugin telemetry is tagged and sampled independently from host telemetry.** Plugin metrics do not pollute host metrics. When we measure "average IPC latency," we want to know the latency for host-originated calls, not the latency for a plugin that is making 1000 calls per second. Tagging and sampling independently means that plugin performance problems are visible in their own dashboard, not hidden in the aggregate.

---

## 4. The Plugin Paradox — Extensibility AND Security

### The Paradox

The most valuable platform is the one that anyone can extend. The most secure platform is the one that no one can extend. These goals are in direct tension: every extension point is an attack surface, every capability granted is a capability that can be abused, and every plugin loaded is a piece of code the platform did not write and cannot fully trust.

This paradox is not unique to VibeCode. It is the fundamental paradox of all platform computing. The web browser faces it: JavaScript is powerful enough to create rich applications but must be sandboxed to prevent malicious behavior. The operating system faces it: third-party applications extend the system's capabilities but must be isolated to prevent them from corrupting the system or each other. The mobile platform faces it: app stores democratize distribution but must gate access to prevent harm.

The naive resolution is to choose one side: either maximize extensibility (and accept the security risks) or maximize security (and accept the limitations). Both choices are failures. A platform that is extensible but insecure will lose its users to security incidents. A platform that is secure but inextensible will lose its users to frustration and stagnation.

VibeCode resolves the paradox through architecture, not policy. Policy can be bypassed; architecture cannot.

### The Resolution

VibeCode resolves the paradox through three architectural decisions:

#### 1. Isolation First, Integration Second

A plugin starts in a sandbox with zero capabilities. Every capability must be explicitly requested in the manifest, approved by the user, and enforced by the runtime. The default is no access; access is granted, not revoked.

This is the "default deny" principle applied to plugin architecture. It is the same principle that governs firewall rules, IAM policies, and zero-trust networking. The assumption is not that plugins are malicious — the assumption is that the system does not know whether a plugin is malicious, and the only safe default is to assume it might be.

The practical consequence is that adding a new capability to the plugin API is a deliberate, reviewed, and documented process. Every new capability must be justified, must have a clear scope, and must be enforceable at runtime. Capabilities that cannot be bounded (e.g., "arbitrary code execution") are never added to the API. If a plugin needs something that the API cannot provide safely, the answer is not to punch a hole in the sandbox — the answer is to extend the API with a capability that *can* be provided safely.

#### 2. Capability-Based Security, Not Identity-Based Security

The system does not ask "who is this plugin?" — it asks "what can this plugin do?" Capabilities are fine-grained, compositional, and auditable. A plugin that only needs `commands` and `telemetry` cannot access `fs` or `network`, regardless of who wrote it or how trusted the author is.

Identity-based security (deciding what a plugin can do based on who wrote it) fails for three reasons:

1. **Identity can be forged.** A plugin can claim to be written by anyone. Without a robust code-signing infrastructure (which itself requires trusting the signers), identity is unreliable.

2. **Identity is coarse.** Even if we could verify identity perfectly, "a plugin by Author X" does not tell us what the plugin does. Author X may write excellent plugins, but their plugin might still have a bug that accesses files it shouldn't. Identity is the wrong abstraction for access control.

3. **Identity is static.** A plugin that was trustworthy yesterday may be compromised today (supply-chain attacks). Capability-based security does not care about provenance — it cares about behavior.

Capabilities are the right abstraction because they are:
- **Fine-grained**: `fs.read` is separate from `fs.write` is separate from `fs.delete`.
- **Compositional**: A plugin can request `commands` + `telemetry` without implying any other capability.
- **Auditable**: The manifest lists every capability the plugin requests. The user can review this list before activation. The runtime enforces it during execution.

#### 3. Graduated Trust, Not Binary Trust

Trust levels (standard, trusted, restricted) create a spectrum rather than a binary allow/deny. A standard plugin gets basic capabilities automatically. A trusted plugin gets elevated capabilities only after explicit user consent. A restricted plugin is locked down to the minimum viable capability set.

Binary trust (trusted/untrusted) fails because it forces a false choice. Most plugins are neither fully trusted nor fully untrusted — they are partially trusted. A theme plugin needs no capabilities at all. A language server plugin needs file system access but not network access. A code review plugin needs network access but not file system access. Binary trust cannot express these nuances.

Graduated trust acknowledges that trust is not binary and that the cost of an incorrect trust decision is not uniform. Giving a theme plugin too many capabilities is wasteful but not dangerous. Giving a network-enabled plugin too many capabilities is dangerous. Graduated trust lets us calibrate the cost of trust decisions to the risk they carry.

The three trust levels map to three consent models:

| Trust Level | Capabilities | Consent Required |
|-------------|-------------|------------------|
| `standard` | Basic (`commands`, `telemetry`, `configuration`) | None (pre-approved) |
| `trusted` | Elevated (`fs`, `network`, `ipc`) | Explicit user approval |
| `restricted` | Minimal (`commands` only) | None (locked down) |

### Code Examples

#### PluginAPI Proxy Pattern

Every API call is intercepted and validated. The proxy is the boundary between the plugin and the host. The plugin sees a typed interface; the proxy sees a gate.

```typescript
// plugin-api.ts — Every API call is intercepted and validated
export class PluginAPIProxy implements PluginAPIv1 {
  constructor(
    private pluginId: string,
    private capabilities: Set<string>,
    private sandbox: PluginSandbox,
  ) {}

  get fs(): PluginFsAPI {
    if (!this.capabilities.has('fs')) {
      throw new CapabilityError(this.pluginId, 'fs');
    }
    return new PluginFsProxy(this.pluginId, this.sandbox);
  }

  get ipc(): PluginIpcAPI {
    if (!this.capabilities.has('ipc')) {
      throw new CapabilityError(this.pluginId, 'ipc');
    }
    return new PluginIpcProxy(this.pluginId, this.sandbox, this.rateLimiter);
  }
  // ... other capability-gated APIs
}
```

The proxy pattern ensures that capability checking is not a convention — it is a guarantee. A plugin cannot bypass the proxy because the proxy is the only object the sandbox exposes. The `vibecode` global in the sandbox context *is* the proxy. There is no `require('fs')`, no `process`, no `global` — only the mediated API surface.

#### Sandbox Mediation

The sandbox is the execution environment for plugin code. It is a `vm.Context` with a mediated `require`, a mediated `console`, and the `vibecode` API as the only bridge to the host.

```typescript
// plugin-sandbox.ts — Mediated require with allowlist
export class PluginSandbox {
  private readonly ALLOWED_MODULES = new Set([
    'path', 'util', 'url', 'querystring', 'crypto',
  ]);

  createIsolatedContext(pluginId: string, api: PluginAPIv1): vm.Context {
    const mediatedRequire = (module: string) => {
      if (!this.ALLOWED_MODULES.has(module)) {
        throw new SandboxError(pluginId, `Module "${module}" is not allowlisted`);
      }
      return require(module);
    };

    return vm.createContext({
      require: mediatedRequire,
      console: this.createMediatedConsole(pluginId),
      vibecode: api,           // The ONLY bridge to the host
      setTimeout, clearTimeout, // Timers are allowed but resource-limited
    });
  }
}
```

The allowlist is intentionally small. It contains only modules that are stateless, deterministic, and side-effect-free. A plugin that needs `fs` does not `require('fs')` — it uses `vibecode.fs`, which is the capability-gated proxy. A plugin that needs `http` does not `require('http')` — it uses `vibecode.network`, which is the capability-gated proxy. The sandbox ensures that all access is mediated, all mediation is capability-gated, and all capability gating is auditable.

#### Capability Consent Flow

When a plugin requests elevated capabilities, the user must approve. If the user denies, the plugin can still activate with reduced capabilities — it is not all-or-nothing.

```typescript
// Capability consent flow — user must approve elevated capabilities
async function activatePlugin(
  manifest: PluginManifest,
  userConsent: ConsentProvider,
): Promise<ActivationResult> {
  const requestedCapabilities = new Set(manifest.capabilities);
  const trustedCapabilities = requestedCapabilities.filter(
    c => CAPABILITY_TRUST_LEVELS[c] === 'trusted'
  );

  if (trustedCapabilities.length > 0) {
    const approved = await userConsent.requestApproval({
      pluginId: manifest.name,
      capabilities: trustedCapabilities,
      reason: `${manifest.displayName} requests trusted capabilities: ${trustedCapabilities.join(', ')}`,
    });

    if (!approved) {
      // Plugin can still activate with reduced capabilities
      for (const cap of trustedCapabilities) {
        requestedCapabilities.delete(cap);
      }
    }
  }

  return { capabilities: requestedCapabilities, consented: true };
}
```

The "degraded activation" pattern is critical. If a plugin that requests `fs` and `commands` is denied `fs`, it still activates with `commands`. The plugin's code is responsible for handling the case where a capability it requested is not available — the API proxy will throw `CapabilityError` if the plugin tries to use a capability it does not have. This is graceful degradation, not silent failure. The plugin can check `vibecode.fs` availability and adjust its behavior, or it can catch the `CapabilityError` and inform the user.

---

## 5. The Multi-Window Challenge — Multiplicity AND Coherence

### The Challenge

The most useful desktop application is the one that lets you work on multiple things at once. The most reliable desktop application is the one that does one thing at a time. These goals are in direct tension: every additional window is an additional renderer process that can crash, consume memory, and compete for CPU time. Every shared state change must propagate to all windows consistently. Every window closure must be coordinated to prevent data loss. And every window must operate independently enough that a crash in one does not take down the others.

This challenge is not unique to VibeCode. Every multi-window desktop application faces it: the web browser (each tab is effectively a window), the IDE (multiple editors), the terminal multiplexer (multiple sessions). The naive resolution is to treat each window as a completely independent process with no shared state. But this fails because users expect consistency: changing the theme in one window should change it in all windows. The other naive resolution is to treat all windows as views into a single state. But this fails because each window has independent content: the files open in Window A are not the files open in Window B.

VibeCode resolves the challenge through a clear partitioning of state into window-scoped and global categories, mediated by the IpcRouter.

### The Resolution

VibeCode resolves the multi-window challenge through three architectural decisions:

#### 1. Explicit State Partitioning

State is explicitly categorized as either window-scoped or global at the type level. There is no ambiguous state. Every piece of state in the system belongs to one category or the other, and the categorization is enforced by the type system. Window-scoped state is stored in `WindowSession` and persists per-window. Global state is stored in the Kernel `StateStore` and propagates to all windows via `IpcRouter.broadcast()`.

The key insight is that the partitioning must be explicit at the type level, not at the convention level. A `WindowState` type cannot accidentally contain global state, because the type system prevents it. A `GlobalState` type cannot accidentally contain window-scoped state, because the type system prevents it. This is the same philosophy as Principle #2: types are the architecture.

#### 2. Crash Isolation Boundaries

Each window runs in its own renderer process. If a renderer crashes, only that window is affected. The WindowManager detects the crash through the BrowserWindow `crashed` event, enters the window into an error state, and attempts recovery from the persisted WindowSession. Other windows continue operating normally throughout this process.

This is the same isolation philosophy as the plugin system (Principle #10). Just as a plugin crash must not affect the host, a window crash must not affect other windows. The isolation boundary is the renderer process itself, enforced by the operating system's process isolation.

The practical consequence is that window state must be persisted proactively, not just on close. If a renderer crashes without warning, the last persisted state is all that survives. WindowSession persists state on every significant change (file open, file close, cursor move, layout change) using atomic writes to prevent corruption.

#### 3. Coordinated Shutdown

When the application shuts down, windows must close in a specific order to prevent data loss. The ordering is: (1) close all panels (they share their parent's state), (2) close all secondary windows (reverse creation order, giving each a chance to save), (3) close dialog windows, (4) close the main window (last, because it controls the application lifecycle), (5) quit the application.

Each window in the closing sequence is given a configurable timeout (default: 5 seconds) to complete its shutdown. If a window does not respond within the timeout, it is force-closed and a warning is logged. This is the same timeout pattern used in plugin deactivation: give the component a chance to clean up, but do not let it block the shutdown indefinitely.

### Code Examples

#### WindowManager Coordination

The WindowManager coordinates window creation, focus, and shutdown. It is the single authority for window lifecycle — no other module may create or close windows directly.

```typescript
// window-manager.ts — Window lifecycle coordination
class WindowManager {
  private windows: Map<WindowId, WindowHandle> = new Map();
  private readonly MAX_WINDOWS: number;

  async createWindow(config: WindowConfig): Promise<WindowHandle> {
    if (this.windows.size >= this.MAX_WINDOWS) {
      throw new WindowLimitError(this.MAX_WINDOWS);
    }

    const handle = new WindowHandle(
      generateWindowId(),
      config.role,
      config.parentId,
    );

    this.windows.set(handle.id, handle);
    this.ipcRouter.registerWindow(handle.id, handle);
    await handle.load(config.url);

    return handle;
  }

  async shutdown(): Promise<void> {
    // Ordered shutdown: panels → secondary → dialog → main
    const ordered = this.getShutdownOrder();
    for (const handle of ordered) {
      await handle.close(this.gracefulShutdownTimeoutMs);
      this.windows.delete(handle.id);
      this.ipcRouter.unregisterWindow(handle.id);
    }
  }
}
```

The `getShutdownOrder()` method returns windows in the correct closure sequence, ensuring that panels are closed before their parents, and secondary windows are closed before the main window. This deterministic ordering prevents the common failure mode where closing a parent window strands its children.

#### IPC Router Enrichment

Every IPC message is enriched with window context before being routed. This enrichment is automatic and transparent to the sender.

```typescript
// ipc-router.ts — Message enrichment and routing
class IpcRouter {
  private handlers: Map<WindowId, Map<string, IpcHandler>> = new Map();
  private globalHandlers: Map<string, IpcHandler> = new Map();

  route(message: RawIpcMessage): EnrichedIpcMessage {
    const enriched: EnrichedIpcMessage = {
      channel: message.channel,
      windowId: message.senderWindowId,
      windowRole: this.getRole(message.senderWindowId),
      traceId: generateTraceId(),
      timestamp: Date.now() as TimestampMs,
      payload: message.payload,
    };
    return enriched;
  }

  async broadcast(channel: string, payload: unknown): Promise<void> {
    for (const [windowId, handle] of this.handlers) {
      await handle.send(channel, payload);
    }
  }
}
```

The enrichment pattern ensures that every handler knows which window originated a message, what role that window has, and how to trace the message across the distributed system. This is the same traceability philosophy as Principle #9: observability is not optional.

#### Window-Scoped State Access

Window-scoped state is accessed through the WindowHandle, which provides typed getters and setters that automatically persist changes.

```typescript
// window-handle.ts — Window-scoped state access
class WindowHandle {
  private state: WindowSessionState;

  get openFiles(): FilePath[] {
    return this.state.openFiles;
  }

  async openFile(path: FilePath): Promise<void> {
    this.state.openFiles.push(path);
    this.state.unsavedChanges.set(path, false);
    await this.session.persist(this.id, this.state);
  }

  async closeFile(path: FilePath): Promise<boolean> {
    if (this.state.unsavedChanges.get(path)) {
      const shouldClose = await this.confirmClose(path);
      if (!shouldClose) return false;
    }
    this.state.openFiles = this.state.openFiles.filter(f => f !== path);
    this.state.unsavedChanges.delete(path);
    await this.session.persist(this.id, this.state);
    return true;
  }
}
```

The WindowHandle acts as the boundary between the renderer process and the persisted session state. Every state mutation is immediately persisted through the WindowSession, ensuring that crash recovery can restore the window to its last known state. The `confirmClose` method for unsaved files is the last line of defense against data loss — it is called before any file is removed from the open files list, giving the user a chance to save.

---

## 6. Dependency Inversion — The tray.ts Case Study

The Dependency Inversion Principle (DIP) states that high-level modules should not depend on low-level modules; both should depend on abstractions. In VibeCode, this principle is not a suggestion — it is a structural invariant enforced by the module graph.

### 5.1 The Problem

Consider the system tray. The tray is a high-level concept: "show an icon in the operating system's notification area that reflects the application's state." The implementation is a low-level detail: calling Electron's `Tray` API, setting the icon, handling click events.

If the kernel imports `Tray` directly, the kernel depends on Electron. If Electron's API changes, the kernel changes. If we want to test the kernel without a tray, we cannot — the dependency is hard. If we want to run the kernel on a platform that does not have a tray (headless CI), we cannot — the dependency is hard.

### 5.2 The Solution

The kernel does not import `Tray`. The kernel defines a `TrayController` interface in `kernel/types.ts`:

```typescript
interface TrayController {
  setState(state: TrayState): void;
  setTooltip(text: string): void;
  destroy(): void;
}
```

The `runtime/tray` module implements this interface and registers itself with the kernel at startup. The kernel calls methods on the interface, never on the implementation.

```
kernel/types.ts  ←  defines TrayController interface
kernel/state.ts  ←  calls TrayController.setState()
runtime/tray.ts  ←  implements TrayController, registers with kernel
```

The dependency arrows point upward: `runtime/tray.ts` depends on `kernel/types.ts`, not the other way around. The kernel is oblivious to the implementation. The implementation is substitutable. Testing is trivial (provide a mock). Platform adaptation is trivial (provide a no-op on headless CI).

### 5.3 The General Pattern

The tray case study is not special — it is representative. Every cross-layer dependency in VibeCode follows this pattern:

1. The kernel defines an interface in `kernel/types.ts`.
2. The runtime module implements the interface.
3. The runtime module registers the implementation with the kernel.
4. The kernel calls the interface, never the implementation.

This pattern applies to: the tray, the file watcher, the language client, the terminal, the update checker, the plugin manager, and every other runtime service. The kernel is a pure consumer of abstractions; the runtime is a pure provider of implementations.

### 5.4 Phase 8 Extension: Plugin Dependency Inversion

The same dependency inversion principle applies to plugins: plugins depend on the `PluginAPI` interface (defined in `kernel/types.ts`), never on concrete service implementations. The `PluginAPI` is the inversion boundary.

When a plugin calls `vibecode.fs.readFile()`, it is calling an interface method. The concrete implementation — whether it delegates to the main process, to a worker, or to a cache — is irrelevant to the plugin. The plugin cannot see the implementation, cannot access the implementation, and cannot depend on the implementation. This is dependency inversion applied at the plugin boundary: the plugin and the host both depend on the abstraction (`PluginAPIv1`), and neither depends on the other's internals.

This inversion has a practical benefit: it allows the host to change its internal implementation without breaking any plugin. If we replace the file system implementation with a virtualized file system for remote development, plugins do not need to change. They still call `vibecode.fs.readFile()`. The interface is stable; the implementation is fluid.

---

## 7. Composition Over Inheritance — Pattern Reference

Inheritance creates tight coupling: a subclass depends on its superclass's implementation, not just its interface. Composition creates loose coupling: an object depends on the interfaces of its collaborators, not their implementations.

VibeCode uses composition everywhere. There are no class hierarchies deeper than one level. There are no abstract base classes that encode behavioral assumptions. There are no template method patterns that require subclasses to override hooks.

### 6.1 The Composed State Handler

Instead of a `BaseStateHandler` with virtual methods:

```
// ❌ Inheritance approach
class BaseStateHandler {
  onEnter(): void { /* default */ }
  onExit(): void { /* default */ }
  onEvent(event: AppEvent): void { /* abstract */ }
}
```

VibeCode uses a composed state handler:

```typescript
// ✓ Composition approach
interface StateHandler {
  onEnter(state: AppState): void;
  onExit(state: AppState): void;
  onEvent(event: AppEvent): AppState | null;
}

function composeHandlers(
  ...handlers: Partial<StateHandler>[]
): StateHandler {
  return {
    onEnter: (state) => handlers.forEach(h => h.onEnter?.(state)),
    onExit: (state) => handlers.forEach(h => h.onExit?.(state)),
    onEvent: (event) => {
      for (const h of handlers) {
        const next = h.onEvent?.(event);
        if (next) return next;
      }
      return null;
    },
  };
}
```

Composition allows handlers to be added, removed, and reordered without modifying any class. It allows the same handler to be used in multiple states. It allows handlers to be tested independently. It is more code, but it is more flexible code.

### 6.2 The Composed Error Handler

Error handling follows the same pattern:

```typescript
interface ErrorHandler {
  canHandle(error: VibeCodeError): boolean;
  handle(error: VibeCodeError): ErrorAction;
}

type ErrorAction =
  | { type: 'retry'; delay?: number }
  | { type: 'ignore' }
  | { type: 'escalate' }
  | { type: 'shutdown' };
```

Error handlers are composed into a chain. Each handler is asked "can you handle this?" in order. The first handler that can handle the error does so. This is the Chain of Responsibility pattern, but implemented with composition, not inheritance.

### 6.3 Plugin Composition Pattern

Phase 8 extends the composition-over-inheritance principle into the plugin architecture: plugins compose behaviors through contributions rather than class inheritance.

A plugin does not extend a `BasePlugin` class or override virtual methods. Instead, a plugin declares contributions in its manifest:

```typescript
// vibecode-plugin.json
{
  "name": "my-theme",
  "contributions": {
    "themes": [{ "id": "my-theme-dark", "label": "My Dark Theme", "path": "./themes/dark.json" }],
    "commands": [{ "id": "my-theme.toggle", "label": "Toggle Theme", "handler": "./src/commands/toggle.ts" }],
    "menus": [{ "command": "my-theme.toggle", "when": "config.my-theme.enabled", "group": "1_modification" }]
  }
}
```

Each contribution point (`themes`, `commands`, `menus`, `languages`, `debuggers`, etc.) is a separate compositional unit. The plugin does not inherit behavior from a base class — it contributes discrete, typed, composable units to the platform's extension registry. The platform collects contributions from all active plugins and merges them into a unified configuration.

This approach has three advantages over class inheritance:

1. **Granularity**: A plugin can contribute a single command without implementing an entire plugin interface. The contribution is the unit of composition, not the plugin.

2. **Declarability**: Contributions are declared in the manifest, which means they can be inspected, validated, and listed without executing plugin code. The platform knows what a plugin contributes before it activates the plugin.

3. **Composability**: Multiple plugins can contribute to the same contribution point (e.g., multiple plugins can contribute commands). The platform merges these contributions deterministically, using the `group` and `when` fields to resolve ordering and visibility. No plugin needs to know about any other plugin.

---

## 8. Single Source of Truth — kernel/types.ts

In a system of any size, the same concept appears in multiple places. `AppState` is used by the kernel, the renderer, the tests, and the documentation. If these representations drift — if the kernel has a state that the renderer does not handle — the system is broken.

The solution is a single source of truth: `kernel/types.ts`. Every type that crosses a module boundary is defined here, exactly once. Modules import types from `kernel/types.ts`; they never define their own copy.

### 7.1 The Type Registry

| Type | Used By | Purpose |
|------|---------|---------|
| `AppState` | kernel/state, renderer/main, tests/ | Application lifecycle state enum |
| `AppEvent` | kernel/state, renderer/main, plugins/plugin-manager | Events that trigger state transitions |
| `TransitionMap` | kernel/state, tests/ | Legal state transition definitions |
| `IpcChannel` | ipc/channels, main/handlers, renderer/bridge | Typed IPC channel definitions |
| `VibeCodeError` | All modules | Base error class with namespaced codes |
| `EditorState` | renderer/editor, kernel/state | Editor mode and content state |
| `WorkspaceConfig` | kernel/config, renderer/workspace | Workspace configuration schema |
| `FileEntry` | files/index, files/watcher, renderer/explorer | Indexed file metadata |
| `SearchResult` | search/engine, renderer/search | Structured search result type |
| `LanguageConfig` | languages/manager, renderer/editor | Language server configuration |
| `TerminalSession` | terminal/manager, renderer/terminal | Terminal session state |
| `PluginState` | plugins/plugin-manager, kernel/state | Plugin lifecycle state enum |
| `PluginManifest` | plugins/plugin-registry, plugins/plugin-manager | Plugin manifest schema type |
| `PluginCapability` | plugins/plugin-api, plugins/plugin-sandbox | Capability identifier type |
| `TrustLevel` | plugins/plugin-registry, plugins/plugin-api | Plugin trust classification |
| `PluginAPIv1` | plugins/plugin-api | Plugin API surface contract |
| `ResourceLimits` | plugins/plugin-sandbox | Per-plugin resource constraints |
| `ContributionPoint` | plugins/plugin-registry, runtime/menu, runtime/tray | Declarative UI contribution type |
| `WindowState` | window/window-manager, window/window-handle | Window lifecycle state enum |
| `WindowRole` | window/window-manager, window/window-handle | Window role classification |
| `WindowId` | window/window-manager, window/ipc-router, window/window-session | Branded window identifier |
| `EnrichedIpcMessage` | window/ipc-router, kernel/ipc | IPC message with window context |
| `WindowSessionState` | window/window-session, window/window-handle | Per-window persisted state |

### 7.2 The Rule of One

The rule is simple: if a type crosses a module boundary, it lives in `kernel/types.ts`. If a type is used only within a single module, it lives in that module. The boundary between "shared" and "local" is the module boundary.

This rule prevents two kinds of drift:

1. **Structural drift**: Two modules define the same type differently. The compiler catches this at build time (type mismatch), but only if the types are imported from the same source. If each module defines its own copy, the compiler cannot catch the drift.

2. **Semantic drift**: Two modules use the same type name but mean different things. This is more insidious because the compiler cannot catch it — the types are structurally compatible but semantically different. The single source of truth prevents this by forcing all modules to agree on the definition.

### 7.3 The Export Discipline

`kernel/types.ts` exports types only. It does not export functions, constants, or classes. This discipline ensures that `kernel/types.ts` remains a pure type definition file — a lexicon, not a library. Types have no runtime cost and no side effects. Functions and constants do.

There is one exception: `VibeCodeError` is a class, and it is exported from `kernel/types.ts`. This exception is justified because `VibeCodeError` is both a type and a contract — every module that creates an error must use this class, and the class's constructor enforces the contract (namespaced code, required message, optional context).

---

## 9. Measurement and Observability

A system that is not measured is a system that is not understood. VibeCode measures everything that matters, and it defines what matters in advance. Metrics are not discovered after deployment — they are designed before implementation.

### 8.1 The Three Pillars

Observability in VibeCode rests on three pillars:

1. **Structured logging**: Every significant event is logged as a JSON object with a known schema. Logs are not "messages" — they are records. They have types, they have fields, and they are queryable.

2. **Metrics**: Every performance-sensitive operation is instrumented with a metric. Metrics are not "counts" — they are time series. They have units, they have dimensions, and they are aggregatable.

3. **Traces**: Every cross-boundary operation (IPC, plugin API, file system) is traced. Traces are not "logs" — they are directed acyclic graphs. They have spans, they have parent-child relationships, and they are visualizable.

### 8.2 The Telemetry Pipeline

```
Operation
  → Instrumentation (in-code)
  → Telemetry Bus (in-process)
  → Sampler (in-process)
  → Batch Buffer (in-process)
  → Telemetry Service (main process)
  → Local Store (filesystem)
  → [Optional] Remote Upload (opt-in only)
```

The pipeline is lossless from instrumentation to local store. The sampler reduces volume for remote upload but does not affect local storage. The user can always inspect their own telemetry.

### 8.3 Metrics Catalog

| Metric | Type | Unit | Aggregation |
|--------|------|------|-------------|
| `startup.duration_ms` | Gauge | ms | p50, p95, p99 |
| `state.transition.duration_ms` | Histogram | ms | p50, p95 |
| `ipc.round_trip.duration_ms` | Histogram | ms | p50, p95, p99 |
| `ipc.channel.errors` | Counter | count | sum |
| `render.frame.duration_ms` | Histogram | ms | p50, p95, p99 |
| `file.index.size` | Gauge | files | p50 |
| `file.index.update.duration_ms` | Histogram | ms | p50, p95 |
| `error.count` | Counter | count | sum by code |
| `memory.heap_used_mb` | Gauge | MB | max |
| `memory.heap_total_mb` | Gauge | MB | max |

### 8.4 Phase 8 Extensions: Plugin Metrics

Plugin observability is not mixed with host observability. Every plugin metric is tagged with the plugin's ID, sampled independently, and surfaced in a dedicated dashboard. This separation ensures that a misbehaving plugin cannot hide in the aggregate noise.

| Metric | Type | Unit | Aggregation | Budget/Target |
|--------|------|------|-------------|---------------|
| `plugin.activation.duration_ms` | Histogram | ms | p50, p95 by plugin_id | Budget: < 500ms per plugin |
| `plugin.crash.rate` | Counter | crashes / 1000 activation-hours | sum by plugin_id | Target: < 0.5 |
| `plugin.memory.heap_used_mb` | Gauge | MB | max by plugin_id | Budget: `maxPluginMemoryMb` limit |
| `plugin.ipc.messages_per_second` | Histogram | msg/s | p50, p95 by plugin_id | Budget: `pluginIpcRateLimit` |
| `plugin.capability.utilization` | Gauge | ratio | avg by plugin_id | N/A (diagnostic) |

#### Plugin Activation Latency

Time from activation event trigger to `activated` state. Budget: < 500ms per plugin. This metric captures the full cost of activating a plugin: resolving its manifest, requesting consent, creating the sandbox, executing the `activate()` function, and registering its contribution points. If this metric exceeds the budget, the plugin is doing too much work in its `activate()` function and should defer initialization to a later phase.

#### Plugin Crash Rate

Crashes per 1000 activation-hours. Target: < 0.5. A "crash" is any unhandled exception that propagates out of the plugin's execution context. The sandbox catches these exceptions, deactivates the plugin, and logs the crash. The crash rate is calculated as `(crashes / total_activation_hours) * 1000`. A rate above the target indicates a plugin that is unstable and needs attention — either from its author or from the platform team.

#### Plugin Memory Usage

Per-plugin heap consumption, tracked against `maxPluginMemoryMb` limit. Memory is measured by the sandbox's `vm.Context` memory snapshot, which captures the total heap size of the plugin's execution context. When a plugin exceeds its memory limit, the sandbox triggers a warning at 80% and terminates the plugin at 100%. The metric is tracked continuously, not just at the point of termination, so that we can identify memory growth trends before they become memory failures.

#### Plugin IPC Volume

Messages per second per plugin, tracked against `pluginIpcRateLimit`. IPC is the most expensive operation a plugin can perform because it crosses the sandbox boundary and (potentially) the process boundary. A plugin that sends too many messages per second degrades the performance of the entire system, not just its own execution. The rate limiter enforces the limit by throttling or rejecting messages that exceed the threshold. The metric tracks actual volume against the limit, so that we can identify plugins that are approaching the limit before they hit it.

#### Plugin Capability Utilization

Which capabilities each plugin actually uses vs. requests. A plugin that requests `fs`, `network`, and `ipc` but only uses `fs` is overprivileged. Over time, this metric helps identify plugins that should have their capability declarations reduced. This is not a security enforcement mechanism — it is a diagnostic tool that helps plugin authors write more precise manifests and helps the platform team identify potential supply-chain risks (plugins that request more than they need).

### 9.5 Phase 9 Extensions: Multi-Window Metrics

The multi-window system introduces new observability dimensions that require dedicated metrics:

- **Window count**: The number of active windows at any point in time, broken down by role (main, secondary, dialog, panel, devtools). This metric is critical for capacity planning and for detecting applications that are approaching the window limit. If the average window count is consistently above 7, the default limit of 10 may need to be increased or the user may need guidance on window management.

- **Per-window IPC latency**: Each window's IPC round-trip time, measured independently. In a multi-window system, a single slow window should not be confused with a slow system. Per-window latency allows the performance monitor to identify which specific window is causing delays, enabling targeted investigation. Latency spikes in a single window may indicate a renderer that is overloaded with DOM updates or a plugin that is consuming excessive CPU in that window.

- **Cross-window message volume**: The number of messages routed between windows per second. High cross-window message volume can indicate excessive coupling between windows (e.g., windows are synchronizing state that should be global, or windows are sending messages that should be handled by the main process). The IpcRouter logs this metric with tags for source and destination window IDs, enabling diagnosis of communication hotspots.

- **Window session restoration time**: The time from session file read to window `ready` state during startup restoration. This metric is critical for understanding the user's perceived startup time when multiple windows are restored. If restoration time grows linearly with the number of windows, the restoration process may need to be parallelized.

- **Window crash rate**: The rate at which renderer processes crash, broken down by window role. A high crash rate for secondary windows may indicate a bug in the multi-window IPC layer, while a high crash rate for panels may indicate that detached panels have insufficient error handling. Each crash is logged with the window ID, role, and last known state, enabling post-mortem analysis.

### 9.6 Phase 10 Extensions: Production Observability Metrics

| Metric | Source | Threshold | Description |
|--------|--------|-----------|-------------|
| Crash rate | Crash aggregation endpoint | < 1% of sessions | Percentage of sessions that end in a crash |
| Crash-to-recovery rate | UpdateManager | > 95% | Percentage of crashed sessions that successfully restore |
| Update adoption rate | Update manifest analytics | > 80% within 7 days | Percentage of users on the latest stable version |
| Telemetry opt-in rate | Settings analytics | Monitored (no threshold) | Percentage of users who have opted into telemetry |
| Median cold start | Performance monitor | ≤ 2 seconds | 50th percentile of cold startup time in production |
| P95 cold start | Performance monitor | ≤ 3 seconds | 95th percentile of cold startup time in production |
| Window creation time | WindowManager | ≤ 100ms | Time from createWindow() to renderer did-finish-load |
| IPC round-trip P95 | IpcRouter | ≤ 50ms | 95th percentile of IPC message round-trip time |

---

## 10. Phase History

| Phase | Name | Date | Key Changes |
|-------|------|------|-------------|
| Phase 1 | Foundation | 2024-06-01 | Kernel architecture, state machine, type system |
| Phase 2 | IPC Layer | 2024-08-15 | Typed IPC channels, validation, error handling |
| Phase 3 | File System | 2024-10-01 | File watcher, index, search engine |
| Phase 4 | Editor Core | 2024-12-01 | Editor integration, language server protocol |
| Phase 5 | Terminal | 2025-01-15 | Terminal sessions, multiplexer, theming |
| Phase 6 | Configuration | 2025-03-01 | Settings schema, workspace config, migration |
| Phase 7 | Polish & Performance | 2025-04-15 | Performance budgets, telemetry pipeline, accessibility |
| Phase 8 | Plugin Architecture | 2025-05-26 | Plugin system, sandbox, capability gating, contribution points, trust levels |
| Phase 9 | Multi-Window Architecture | 2025-05-27 | Multi-window lifecycle, IPC routing, state partitioning, window roles, session persistence, graceful shutdown |
| Phase 10 | Release Documentation | 2025-05-28 | Delta | CI/CD pipeline, build configuration, release gates, integration tests, CONTRIBUTING.md, Principle #12: Ship When Ready |

---

## 11. Principle #12 Deep Dive: Ship When Ready, Not When Scheduled

The transition from "code that works on my machine" to "code that ships to every user" is one of the hardest problems in software engineering. It is not a technical problem — it is a discipline problem. The discipline to say "not yet" when the calendar says "now." The discipline to enforce quality when there is pressure to compromise. The discipline to automate the release process so that no human can shortcut it.

### The Release Gate as Architecture

VibeCode's release gate is not a checklist — it is architecture. The `check-release-readiness` script at `scripts/check-release-readiness.ts` encodes every quality requirement as a programmatic check. If any check fails, the script exits with a non-zero code, and the release workflow halts. This is not a suggestion — it is a hard requirement enforced by the CI/CD pipeline.

The 10 release gates are:

1. **TypeScript compilation** — `tsc --noEmit` must produce 0 errors. Any type error is a compile-time bug that could become a runtime bug.
2. **ESLint** — `eslint src/` must produce 0 errors. Style inconsistencies and code smells are caught before they reach production.
3. **Import wall** — The custom `no-cross-layer-import` rule must produce 0 violations. Architectural boundaries are not suggestions.
4. **Unit tests** — All 213+ tests must pass. A failing test is a failing promise.
5. **Integration tests** — Boot sequence and state consistency tests must pass. Integration failures indicate cross-module regressions.
6. **Brand audit** — No legacy brand references ("VS Code fork", "VS Code-grade") may exist in the codebase. Brand is identity.
7. **Dependency audit** — No high-severity vulnerabilities may exist in production dependencies. Security is not optional.
8. **Coverage** — kernel/ must maintain ≥80% line coverage. The kernel is the foundation — it must be tested.
9. **Smoke test** — The packaged application must launch within 3 seconds. If the app does not start, nothing else matters.
10. **Performance** — Cold start must be ≤ 2 seconds. Performance is a feature.

### Channel Architecture as Risk Management

The three-channel update system (stable, beta, nightly) is an architectural expression of the principle that different users have different risk tolerances. A professional developer on a deadline needs stability above all else. A contributor testing their plugin needs the latest features. A nightly user is willing to accept breakage in exchange for immediacy.

| Channel | Update Frequency | Stability Contract | Audience |
|---------|-----------------|-------------------|----------|
| stable | Weekly–monthly | Zero known regressions | All users |
| beta | Weekly | Feature-complete, may have minor issues | Early adopters |
| nightly | Daily | No guarantee | Contributors, testers |

The channel architecture ensures that the stable channel never receives a build that has not been validated by the beta channel. This staged rollout is not just a deployment strategy — it is a quality strategy. Every stable release has already been tested by beta users. Every beta release has already been tested by nightly users. The pipeline ensures that quality compounds with each stage.

---

## 12. From Monolith to Platform — The 10-Phase Transformation

This section is an honest retrospective on the 10-phase journey that transformed VibeCode from a monolithic desktop application into a modular, extensible, production-ready platform. It is written not as a victory lap, but as a record of what worked, what didn't, and what we would do differently.

### What We Started With

When the VibeCode project began, `main.ts` was 759 lines. It contained the application lifecycle, window management, menu construction, tray setup, CSP configuration, safe-mode detection, crash handling, and session recovery — all in a single file. Every feature was coupled to every other feature through direct imports and shared mutable state. There was no kernel, no layers, no dependency injection, and no type safety at the architectural level.

The code worked. It launched, it edited files, it ran terminals, and it talked to AI models. But it was not an architecture — it was an accumulation. Features were added by importing directly from `main.ts`, creating a dependency graph that was dense, opaque, and fragile. A change to the tray icon could break crash recovery. A change to the window title could break the CSP headers. The codebase was correct by coincidence, not by construction.

### What We Built

Over 10 phases, we transformed that monolith into a 31-module, 5-layer platform:

```
  759-line main.ts                    31 modules, 5 layers
  ─────────────────                   ─────────────────────
  1 file                              31 files
  0 type boundaries                   22 cross-layer imports (audited)
  0 DI patterns                       3 DI patterns (singleton, lazy, factory)
  0 plugin system                     Plugin sandbox + capability security
  0 multi-window support              WindowManager + IpcRouter + state partitioning
  0 CI/CD                             3 workflows + release gates
  0 tests                             213+ tests
  0 documentation                     5 documentation files (architecture, repository map,
                                         philosophy, contributing, changelog)
```

### Key Architectural Decisions

These decisions defined the transformation. Each one was a fork in the road where we chose the harder path in exchange for long-term architectural integrity.

1. **The Kernel Is Sovereign (Phase 1)**: We chose to centralize all state transitions in the kernel rather than distributing them across modules. This eliminated an entire class of race conditions but required every upper layer to go through the kernel for state changes. In the short term, this was more work. In the long term, it made the system debuggable by construction.

2. **BootConfig DI Pattern (Phase 1)**: Rather than using a framework DI container, we implemented a lightweight DI system through BootConfig. This gave us dependency injection without the overhead of a framework, and it made the initialization order explicit and auditable. The trade-off: no runtime dependency graph visualization, no auto-wiring. Every dependency must be registered manually.

3. **The Import Wall (Phase 4)**: We implemented a custom ESLint rule (`no-cross-layer-import`) that enforces architectural boundaries at compile time. This was controversial — it makes some refactors harder because you cannot temporarily "reach across" a layer. But it prevents the gradual decay that kills layered architectures. The import wall is the immune system of the codebase.

4. **Capability-Based Plugin Security (Phase 8)**: We chose capability-based security over identity-based security. This means the system does not care who wrote a plugin — it cares what the plugin can do. This was more complex to implement (every API call must be gated) but it eliminates the supply-chain attack vector that plagues identity-based systems.

5. **Window-Scoped State Partitioning (Phase 9)**: We chose explicit state partitioning (window-scoped vs global) over a single shared state tree. This means every piece of state has a defined owner, and state changes never "leak" between windows. The trade-off: developers must think about state ownership when adding new state. The benefit: no window can corrupt another window's state.

6. **Release Gates as Architecture (Phase 10)**: We chose to make release readiness a script rather than a human decision. This eliminates the "just this once" temptation and ensures that every release passes the same quality bar. The trade-off: releases cannot be rushed. The benefit: every release that reaches users has been validated by the same automated process.

### What We Would Do Differently

Honesty requires acknowledging what did not go perfectly.

1. **We should have started with the import wall.** The import wall was introduced in Phase 4, but by then some cross-layer dependencies had already formed. Removing them was painful. If we had enforced the import wall from Phase 1, the architecture would have been cleaner from the start.

2. **We should have written integration tests earlier.** Integration tests were added in Phase 10, but they would have caught several regressions that slipped through in earlier phases. The unit test suite was comprehensive, but it did not test the interactions between modules after DI wiring.

3. **The BootConfig DI pattern should have been type-checked at compile time.** The current DI system uses string keys for service registration, which means a typo in a service name is a runtime error, not a compile error. A symbol-based or token-based registration system would have caught these errors earlier.

4. **The plugin sandbox should have been designed for streaming IPC.** The current sandbox serializes all messages through structured clone, which does not support streaming responses. A plugin that wants to stream AI completions must break them into discrete messages. A streaming-capable IPC channel would have been more natural.

5. **We should have documented the "why" alongside the "what."** The architecture docs are excellent at describing what the system does, but they could be better at explaining why decisions were made. The system-philosophy document partially addresses this, but individual module files often lack the rationale for specific design choices.

### The VibeCode That Ships

The application that ships as v1.0.0 is not perfect. It has known issues, it has compromises, and it has decisions that we would make differently with the benefit of hindsight. But it is honest. The architecture reflects its principles. The code respects its boundaries. The tests enforce its invariants. And the release gates ensure that every build that reaches users has passed through the same quality filter.

This is the VibeCode we built. Not the VibeCode we imagined — the VibeCode we earned.

---

## Appendix A: Architectural Decision Records (ADRs)

### ADR-001: Why vm.Context for Sandboxing

**Context**: Plugins must be isolated from the host process. We need a mechanism that prevents plugins from accessing host memory, host APIs, and host globals.

**Decision**: Use Node.js `vm.Context` as the sandboxing mechanism.

**Rationale**:
- `vm.Context` provides JavaScript-level isolation within the same process. It is faster than process-level isolation (spawning a worker process) and simpler than WASM-based isolation.
- The `vm.Context` is not a security boundary — it is an architectural boundary. A determined attacker can escape a `vm.Context` using prototype pollution, `this` capture, or `WeakRef` exploitation. We mitigate these risks with: (1) a frozen prototype chain, (2) a strict `this` binding, and (3) a denylist of known escape vectors.
- For future phases, we plan to offer an optional worker-process isolation mode for plugins that require stronger guarantees. This mode will use the same `PluginAPIv1` interface, so plugins will not need to change.

**Consequences**:
- Plugins share the main process's event loop. A plugin that blocks the event loop blocks the host. This is mitigated by resource limiting and a watchdog that terminates plugins that block for too long.
- Plugin code must be JavaScript (or a language that compiles to JavaScript). Plugins cannot be native binaries.
- Debugging plugins is easier because they run in the same process as the host. The DevTools can inspect plugin contexts directly.

### ADR-002: Why Capability-Based Security

**Context**: We must control what plugins can access. The two dominant models are identity-based (who wrote it) and capability-based (what it can do).

**Decision**: Use capability-based security.

**Rationale**:
- Identity-based security requires a robust code-signing infrastructure, a trusted certificate authority, and a revocation mechanism. We do not have the resources to build and maintain this infrastructure, and we do not want to be a certificate authority.
- Capability-based security is simpler to implement, simpler to audit, and simpler for users to understand. "This plugin can read your files" is a clearer statement than "This plugin was signed by Publisher X."
- Capability-based security degrades gracefully. If a user denies a capability, the plugin can still activate with reduced functionality. Identity-based security is binary: the plugin is trusted or it is not.

**Consequences**:
- Every API method must be gated by a capability. This adds a layer of indirection to every API call, but the cost is O(1) per call (Set membership test).
- The capability set must be curated. Adding a new capability is a design decision that requires security review.
- Capabilities must be fine-grained enough to be meaningful but coarse enough to be manageable. We have chosen the following granularity: `commands`, `configuration`, `telemetry`, `fs`, `fs.read`, `fs.write`, `network`, `ipc`, `clipboard`, `notifications`.

### ADR-003: Why Contribution Points Over API Callbacks

**Context**: Plugins need to extend the platform's UI (menus, commands, themes, etc.). The two dominant models are API callbacks (the plugin registers a callback that the platform calls) and contribution points (the plugin declares a contribution that the platform reads).

**Decision**: Use contribution points.

**Rationale**:
- Contribution points are declarative. They can be read from the manifest without executing plugin code. This means the platform can list a plugin's contributions before activating it, which enables faster startup and better security review.
- Contribution points are composable. Multiple plugins can contribute to the same point, and the platform can merge the contributions deterministically. API callbacks are imperative and order-dependent, which makes composition fragile.
- Contribution points are testable. The manifest is a static artifact that can be validated against a schema. API callbacks are dynamic and can only be tested by executing the plugin.

**Consequences**:
- Some extensions that require dynamic behavior (e.g., context menus that change based on editor state) must combine contribution points with `when` clauses. This is more complex than a pure callback approach but more predictable and auditable.
- The contribution point schema must be versioned and backward-compatible. Once a contribution point is defined, it cannot be removed without a deprecation cycle.

---

## Appendix B: The Philosophy of Isolation

Isolation is not merely a technical mechanism — it is a philosophical stance about the relationship between a platform and its extensions. To isolate is to acknowledge that the platform and its extensions are separate entities with separate concerns, separate lifecycles, and separate responsibilities.

### The Isolation Spectrum

Isolation exists on a spectrum:

1. **No isolation**: The extension runs in the same memory space as the host, with full access to all APIs. This is the "VS Code extension" model. It maximizes extensibility and minimizes overhead, but it means that a buggy extension can crash the host, a malicious extension can steal data, and a poorly written extension can degrade performance for everyone.

2. **API isolation**: The extension runs in the same memory space but can only access the host through a defined API surface. This is the "browser" model. It limits what the extension can do but does not limit the cost of what it does. A buggy extension can still block the event loop or consume all available memory.

3. **Process isolation**: The extension runs in a separate process, communicating with the host through IPC. This is the "web worker" model. It provides both API isolation and resource isolation, but it introduces latency (IPC overhead) and complexity (process management, lifecycle, debugging).

4. **VM isolation**: The extension runs in a sandboxed JavaScript context within the same process. This is the "Node.js vm" model, and it is what VibeCode uses. It provides API isolation and partial resource isolation (memory can be tracked but the event loop is shared), with lower latency than process isolation and lower complexity than process management.

VibeCode chose VM isolation as the default because it offers the best balance of isolation, performance, and developer experience. We acknowledge the limitations (shared event loop, escape vectors) and mitigate them with resource limiting, watchdog timers, and a future option for process isolation.

### The Failure Mode Philosophy

When a plugin fails, the failure must be contained. The containment hierarchy is:

1. **Capability violation**: The plugin tries to access an API it does not have. The proxy throws `CapabilityError`. The plugin catches the error and adjusts its behavior. *Impact: zero. The failure is contained within the plugin.*

2. **Runtime exception**: The plugin throws an unhandled exception during execution. The sandbox catches the exception, logs it, and deactivates the plugin. The host and other plugins are unaffected. *Impact: the plugin is disabled. The failure is contained within the plugin.*

3. **Resource exhaustion**: The plugin exceeds its memory or CPU limits. The watchdog terminates the plugin. The host and other plugins are unaffected. *Impact: the plugin is terminated. The failure is contained within the plugin.*

4. **Event loop blockage**: The plugin blocks the event loop for more than N milliseconds. The watchdog detects the blockage and terminates the plugin. The host may have been temporarily unresponsive, but it recovers. *Impact: temporary degradation. The failure is contained within the plugin and a brief time window.*

5. **Sandbox escape**: The plugin exploits a vulnerability in the `vm.Context` to access host globals. This is the worst-case scenario. The mitigation is: (a) the prototype chain is frozen, (b) `this` is strictly bound, (c) known escape vectors are denylisted, and (d) a future process isolation mode will provide a stronger guarantee. *Impact: potentially total. This is the risk we accept and continuously mitigate.*

The key insight is that each failure mode is more severe than the last, and each is less likely than the last. Capability violations are common and harmless. Runtime exceptions are occasional and contained. Resource exhaustion is rare and recoverable. Event loop blockage is rarer still and briefly disruptive. Sandbox escapes are theoretical and devastating. The architecture is designed to handle the common cases gracefully and the rare cases robustly, while continuously reducing the probability of the catastrophic case.

---

## Appendix C: Glossary of Architectural Terms

| Term | Definition |
|------|-----------|
| **Kernel** | The sovereign module that owns application state and lifecycle. Located in `kernel/`. |
| **Runtime** | The layer of modules that implement the kernel's abstractions. Located in `runtime/`. |
| **Plugin** | A third-party extension that runs in a sandboxed context and extends the platform through contribution points. |
| **Sandbox** | An isolated JavaScript execution context (`vm.Context`) that prevents plugins from accessing host internals. |
| **Capability** | A fine-grained permission that gates access to a specific API surface (e.g., `fs`, `network`, `ipc`). |
| **Trust Level** | A classification of a plugin's privilege level: `standard`, `trusted`, or `restricted`. |
| **Contribution Point** | A declarative extension mechanism that allows plugins to add UI elements, commands, themes, and other features without imperative callbacks. |
| **PluginAPI Proxy** | The typed interface that mediates all communication between a plugin and the host. The only bridge across the sandbox boundary. |
| **Resource Limits** | Per-plugin constraints on CPU, memory, and IPC rate, enforced by the sandbox and watchdog. |
| **Consent Provider** | The UI component that prompts the user to approve elevated capabilities for a plugin. |
| **Transition Map** | A static data structure that defines all legal state transitions for both `AppState` and `PluginState`. |
| **IPC Channel** | A typed, validated, versioned communication path between the main process and the renderer process. |
| **Telemetry Bus** | The in-process event bus that routes instrumentation data from code to the telemetry pipeline. |
| **Degraded Activation** | The pattern where a plugin activates with fewer capabilities than it requested, because the user denied some capabilities. |
| **Platform Extensibility** | VibeCode's model for extending the IDE through plugins, contribution points, and typed APIs. This is the correct term; do not use "VS Code extension compatibility." |

---

## Appendix D: The Covenant with Plugin Authors

This document is not just for the VibeCode core team. It is also a covenant with plugin authors — a promise about the platform they build on.

### What We Promise

1. **API Stability**: The `PluginAPIv1` interface will not change in a breaking way. If we need to add methods, we add them. If we need to change methods, we version the API (`PluginAPIv2`). Your plugin that targets `v1` will continue to work on future versions of VibeCode.

2. **Capability Fairness**: Capabilities are not granted based on who you are. Every plugin, whether written by the core team or a first-time contributor, follows the same capability system. There are no "hidden" APIs or "special" capabilities.

3. **Isolation Guarantees**: Your plugin runs in an isolated context. Other plugins cannot interfere with your plugin, and your plugin cannot interfere with other plugins. If another plugin crashes, your plugin is not affected.

4. **Transparent Failure**: If your plugin is deactivated (due to a crash, a capability violation, or a resource limit), the user is told why. The error message includes the plugin's name, the error code, and a human-readable description. We do not silently kill plugins.

5. **Observability Access**: You have access to the same telemetry infrastructure that the core team uses. You can log structured events, emit metrics, and report errors through the `vibecode.telemetry` API. Your plugin's observability is first-class.

### What We Ask

1. **Declare Your Capabilities Honestly**: Request only the capabilities your plugin actually needs. Overprivileged plugins are flagged by the capability utilization metric and may be subject to user review.

2. **Handle Degraded Activation Gracefully**: If the user denies a capability, your plugin should still work — with reduced functionality, not with broken functionality. Check for capability availability before using it, and provide fallback behavior.

3. **Respect Resource Limits**: Keep your activation fast (< 500ms), your memory usage bounded, and your IPC rate reasonable. If you need more resources, document why in your plugin's README and let the user decide.

4. **Use Contribution Points**: Declare your contributions in the manifest. Do not rely on imperative registration at runtime. Declarative contributions are faster, safer, and more composable.

5. **Test with Restricted Trust**: Test your plugin at all three trust levels. Make sure it works at `restricted` (the most locked-down level). If it does not, document what capabilities it needs and why.

---

*This document is maintained by the VibeCode architecture team. Changes to principles require a review by at least two senior engineers. Changes to ADRs require a review by the security team in addition to the architecture team.*

*Version history: v1.0 (Phase 1) → v2.0 (Phase 2) → v3.0 (Phase 3) → v4.0 (Phase 4) → v5.0 (Phase 5) → v6.0 (Phase 6) → v7.0 (Phase 7) → v8.0 (Phase 7 update) → v9.0 (Phase 7 final) → v10.0 (Phase 8) → v11.0 (Phase 9) → v12.0 (Phase 10)*
