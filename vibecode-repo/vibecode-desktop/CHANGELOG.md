# VibeCode Desktop IDE — CHANGELOG

## Phase 10 — Release Documentation (FINAL)

**Date:** 2025-05-28
**Agent:** Delta (The Integrator)

### Summary

Phase 10 delivers the final release documentation and infrastructure for VibeCode Desktop IDE, completing the 10-phase architectural transformation. This phase introduces integration testing, CI/CD pipeline automation, build configuration for three platforms, release readiness automation, and comprehensive contributing documentation — preparing VibeCode for its v1.0.0 release candidate.

### Key Changes

- **Integration test suite** — Cross-phase integration tests covering boot sequence, state consistency, and module interaction after DI wiring. Tests verify that the full initialization cascade completes within performance budgets and that state transitions are consistent across layers.
- **CI/CD pipeline (3 workflows)** — `ci.yml` (lint, type-check, unit + integration tests, coverage gate), `release.yml` (build installers for macOS/Windows/Linux, code signing, publish to update channel), `smoke-test.yml` (download packaged artifact, launch, verify window appears within 3 seconds, verify basic features work).
- **Build configuration** — Electron Builder configuration (`electron-builder.yml`) supporting three platforms: macOS (Universal DMG + ZIP), Windows (x64 NSIS installer), Linux (x64 AppImage). Code signing for macOS and Windows. Notarization for macOS.
- **Release readiness automation** — `check-release-readiness.ts` script validates all 10 gate criteria (TypeScript 0 errors, ESLint 0 errors, import wall 0 violations, 213+ tests passing, brand audit 0 violations, dependency audit 0 high-severity, coverage ≥80% on kernel/, smoke test passing, performance within budget). `audit-brand.ts` scans for legacy brand references. `audit-deps.ts` checks for vulnerabilities and license compliance.
- **Auto-update channel architecture** — Three channels (stable, beta, nightly) with different update frequencies and stability guarantees. UpdateManager checks the selected channel's manifest on startup and on a configurable interval. Channel selection in Settings → Updates.
- **README.md and CONTRIBUTING.md** — Project overview, quick start, build instructions, development environment setup, code style and conventions, import wall rules, testing requirements, PR checklist, and agent collaboration model documentation.
- **Release gate criteria defined and verified** — 10 objective, automated, non-negotiable release gates enforced by `check-release-readiness.ts` and the CI/CD pipeline. No gate may be waived for schedule reasons.
- **Production observability** — Crash reporting pipeline (opt-in, deduplicated, privacy-filtered), telemetry pipeline (sampled, PII-stripped, user-controllable), and privacy model (no file paths, no file contents, no editor content ever collected or transmitted).
- **4 new BootConfig fields** — `updateChannel`, `crashReportingEnabled`, `updateCheckIntervalMs`, `releaseChannelUrl`.
- **Updated documentation** — Architecture Overview v12.0 FINAL, Repository Map v12.0 FINAL, System Philosophy v12.0 FINAL with new Principle #12: Ship When Ready, Not When Scheduled.

### v1.0.0 Release Candidate

VibeCode Desktop IDE v1.0.0 is the release candidate at the end of the 10-phase transformation:
- 31 modules across 5 layers (Kernel, Runtime, Supervision, Observability) + 2 cross-cutting groups (Plugins, Window)
- 213+ tests with 0 TypeScript errors and enforced import wall
- 3 CI/CD workflows, 3 platform builds, 3 update channels
- 10 non-negotiable release gate criteria
- 5 documentation files (architecture, repository map, philosophy, contributing, changelog)

---

## Phase 9 — Multi-Window Architecture

**Date:** 2025-05-27
**Agent:** Delta (The Integrator)

### Summary

Phase 9 introduces the multi-window architecture for VibeCode Desktop IDE, delivering workspace multiplicity with coordinated lifecycle, partitioned state, and typed IPC routing across multiple independent windows. Each window operates as an isolated workspace with its own renderer process, while sharing global concerns such as settings, theme, keybindings, and plugin registry through the IpcRouter broadcast mechanism. The architecture ensures that a crash in one window does not affect others, and that shutdown is ordered and deterministic.

### Key Changes

- **Multi-window lifecycle management** — Full lifecycle state machine: creating → loading → ready → focused → blurred → minimizing → minimized → closing → closed → error. WindowManager orchestrates all transitions with proper cleanup on each. Support for window session persistence and crash recovery per window.
- **Window role system** — Five defined roles (main, secondary, dialog, panel, devtools) with specific constraints on max count, lifecycle behavior, and shutdown ordering. Main window is always created first and its closure triggers application quit. Maximum of 10 concurrent windows enforced by WindowManager.
- **IPC routing for multi-window** — IpcRouter extends Kernel IPC with three routing patterns: per-window handlers (message scoped to sending window), broadcast (message sent to all active renderers, debounced at 16ms), and global first-responder (message handled by first registered handler). Every IPC message is enriched with window context (windowId, windowRole, traceId, timestamp).
- **Window-scoped vs global state partitioning** — Explicit type-level partitioning: window-scoped state (open files, cursor positions, layout, terminal instances) stored in WindowSession and never crosses window boundaries; global state (settings, theme, keybindings, plugin registry) stored in Kernel StateStore and propagated via IpcRouter broadcast.
- **Window session persistence and crash recovery** — WindowSession serializes per-window state to disk using atomic writes (write-to-temp → rename). On startup, windows are restored from persisted sessions when `restoreWindowSessions` is enabled. Renderer crashes trigger automatic recovery from last persisted state.
- **Graceful shutdown ordering** — Deterministic shutdown sequence: panels close first (reverse creation order per parent), then secondary windows (reverse creation order), then dialogs, then main window. Each window has a configurable timeout (default: 5 seconds) for graceful shutdown before force-close.
- **Maximum window count enforcement** — WindowManager enforces a configurable limit (default: 10) on concurrent windows across all roles. Each renderer process consumes ~50-100MB of memory, and exceeding the limit would degrade performance and risk out-of-memory conditions.
- **4 new modules** — window-manager.ts (eager), window-handle.ts (lazy-ready), ipc-router.ts (eager), window-session.ts (lazy-ready). Total module count increases from 27 to 31.
- **6 new BootConfig fields** — maxWindows, mainWindowBounds, restoreWindowSessions, windowSessionPath, ipcBroadcastDebounceMs, gracefulShutdownTimeoutMs.
- **3 new environment variables** — VIBECODE_MAX_WINDOWS, VIBECODE_NO_SESSION_RESTORE, VIBECODE_WINDOW_SESSION_PATH.
- **60+ new multi-window tests** — Unit tests for window lifecycle state machine, IPC routing (per-window, broadcast, global first-responder), state partitioning, session persistence and restoration, window role constraints, maximum window count enforcement, and graceful shutdown ordering.
- **Updated documentation** — Architecture Overview v11.0, Repository Map v11.0, System Philosophy v11.0 with new Principle #11: Windows as Isolated Workspaces.

---

## Phase 8 — Plugin Architecture

**Date:** 2025-05-26
**Agent:** Delta (The Integrator)

### Summary

Phase 8 introduces the plugin architecture for VibeCode Desktop IDE, delivering a secure, sandboxed, and capability-gated extensibility model. Plugins run in isolated contexts with explicit trust levels and zero-default capabilities, ensuring that platform extensibility never compromises host stability or user safety.

### Key Changes

- **Plugin lifecycle management** — Full lifecycle state machine: discovered → loaded → activated → deactivating → deactivated → error. PluginManager orchestrates transitions with proper cleanup on each. Support for hot reload in development mode.
- **Plugin sandbox with resource isolation** — Node.js vm.createContext() sandbox with mediated require (allowlisted modules only), resource limits (heap, CPU, IPC rate), capability enforcement, and crash isolation. Plugin failures are contained and reported without propagating to the host process.
- **Capability-based security model with trust levels** — Three-tier trust model (standard, trusted, restricted). Every API call is capability-gated through the PluginAPI proxy. Default is zero capabilities; access is granted, not revoked. Elevated capabilities require explicit user consent.
- **Plugin manifest specification** — `vibecode-plugin.json` schema with name, version, entry point, activation events, capabilities, contributions, trust level, and engine constraints. Validated at load time against JSON schema.
- **Plugin API v1 with scoped file system, IPC, commands, telemetry** — Typed API surface exposed to plugins through a proxy. Seven capability categories: fs, ipc, commands, telemetry, ui, network, process. Each with specific trust level requirements and rate limits.
- **Hot reload support for development** — Development plugins loaded from `{userData}/plugins-dev/` directory with automatic reload on file change. Source maps supported for debugging. Hot reload is disabled in production builds.
- **50+ new plugin system tests** — Unit tests for lifecycle state machine transitions, sandbox isolation, capability gating, manifest validation, rate limiting, and resource limit enforcement. Integration tests for activation event routing and plugin-host IPC.
- **Updated documentation** — Architecture Overview v10.0, Repository Map v10.0, System Philosophy v10.0 with new Principle #10: Extensibility Through Isolation.

---

## Phase 7 — Performance Optimization

**Date:** 2025-05-25
**Agent:** Gamma (The Optimizer)

### Summary

Phase 7 focused on performance optimization across the VibeCode Desktop IDE runtime. Lazy initialization, telemetry sampling, and IPC batching reduce startup overhead and runtime resource consumption, while new startup markers and memory optimizations improve observability and efficiency.

### Key Changes

- **Lazy initialization** — Deferred loading of non-critical modules until first use, reducing startup time.
- **Telemetry sampling** — Configurable sampling rates for telemetry events to reduce IPC overhead and disk writes.
- **Startup markers** — Timestamped markers injected across boot sequence for precise startup profiling.
- **Memory optimization** — Reduced resident set through lazy references, buffer pooling, and aggressive GC hints.
- **IPC batching** — Coalesced rapid telemetry and audit events into batched IPC messages, lowering round-trip count.
- **Audit flush configuration** — Configurable flush intervals and batch sizes for audit log persistence.
- **BootConfig extended** — New fields for sampling rate, flush interval, and lazy-init toggles.
- **Updated documentation** — Architecture Overview v9.0, Repository Map v9.0, System Philosophy v9.0.

---

## Phase 6 — Type Safety & Branding Service Extraction

**Date:** 2025-05-24
**Agent:** Beta (The Refiner)

### Summary

Phase 6 strengthened type safety across the codebase and completed the branding service extraction. Runtime safety guards, BrandingCallback inversion, and type consolidation eliminated remaining ambiguities, while cross-layer imports were reduced from 6 to 5 and main.ts slimmed to 15 lines.

### Key Changes

- **runtime-safety-guard.ts** — Centralized runtime type-checking utility for validating inter-layer data contracts.
- **BrandingCallback** — Extracted branding resolution into a callback pattern, fully inverting the dependency.
- **tray.ts fully inverted** — Tray module no longer imports branding directly; receives configuration through callback.
- **Types consolidated** — Unified type definitions across layers, removing duplicates and ensuring single source of truth.
- **Cross-layer imports reduced** — From 6 to 5, continuing the steady decoupling trend.
- **main.ts reduced to 15 lines** — Entry point is now a thin bootstrap shell delegating to the kernel.

---

## Phase 5 — Brand Correction & Final Polish

**Date:** 2025-05-23
**Agent:** Beta (The Refiner)

### Summary

Phase 5 performed a comprehensive brand correction across all source files, documentation, and user-facing strings. Every reference to "VS Code fork" was replaced with "AI-native desktop IDE" and "VS Code-grade" with "production-grade", aligning the codebase with VibeCode's identity as an AI-native desktop IDE.

### Key Changes

- **"VS Code fork" → "AI-native desktop IDE"** — All source comments, string literals, and documentation updated.
- **"VS Code-grade" → "production-grade"** — Quality descriptors corrected across the codebase.
- **Brand audit** — Systematic scan and correction of all legacy references to ensure brand consistency.

---

## Phase 4 — Final Documentation

**Date:** 2025-05-22
**Agent:** Alpha (The Architect)

### Summary

Phase 4 established the foundational documentation suite for VibeCode Desktop IDE. Architecture docs, repository map, system philosophy, cross-layer import rules, and DI patterns were codified, and the CHANGELOG.md was created to track all subsequent phases.

### Key Changes

- **Architecture docs** — Comprehensive architecture overview documenting layers, modules, and data flow.
- **Repository map** — Canonical directory structure and module ownership reference.
- **System philosophy** — Design principles and decision rationale for the IDE platform.
- **Cross-layer import rules** — Explicit rules governing which layers may import from which, preventing coupling drift.
- **DI patterns** — Documented dependency injection patterns used throughout the codebase.
- **CHANGELOG.md created** — Phase tracking document established.

---

## Phase 3 — Observability Layer

**Date:** 2025-05-21
**Agent:** Alpha (The Architect)

### Summary

Phase 3 introduced the observability layer, adding telemetry, health-server, audit-log, status-provider, and failure-map capabilities. Two cross-layer imports were cleaned up and three shims were removed, further tightening the architectural boundaries.

### Key Changes

- **Telemetry** — Structured event emission with configurable sinks and sampling.
- **Health-server** — HTTP endpoint exposing runtime health metrics for external monitoring.
- **Audit-log** — Append-only log of security-relevant operations and state transitions.
- **Status-provider** — Unified status reporting interface aggregated across modules.
- **Failure-map** — Centralized registry of known failure modes with recovery hints.
- **2 cross-layer imports resolved** — Illicit imports refactored into proper dependency injection.
- **3 shims removed** — Legacy compatibility shims eliminated through native implementations.

---

## Phase 2 — Supervision Layer

**Date:** 2025-05-20
**Agent:** Alpha (The Architect)

### Summary

Phase 2 built the supervision layer, adding crash-dump, session-recovery, crash-recovery, watchdog, and auto-updater modules. Three cross-layer imports were addressed and two shims were removed as the supervision infrastructure took shape.

### Key Changes

- **Crash-dump** — Captures process state on crash for post-mortem analysis.
- **Session-recovery** — Persists and restores editing sessions across restarts.
- **Crash-recovery** — Automated recovery workflow triggered after detected crashes.
- **Watchdog** — Process health monitor with configurable timeout and restart policy.
- **Auto-updater** — Update checking and staged rollout with rollback support.
- **3 cross-layer imports resolved** — Dependencies re-routed through proper abstractions.
- **2 shims removed** — Compatibility layers replaced with direct implementations.

---

## Phase 1 — Runtime Layer

**Date:** 2025-05-19
**Agent:** Alpha (The Architect)

### Summary

Phase 1 established the runtime layer and kernel architecture for VibeCode Desktop IDE. Six kernel modules were created, the Runtime module assumed responsibility for lifecycle, window, CSP, safe-mode, tray, and menu management, BootConfig introduced dependency injection, and three shims were removed.

### Key Changes

- **Kernel 6 modules** — Core kernel modules: lifecycle, window-manager, csp, safe-mode, tray, menu.
- **Runtime lifecycle/window/csp/safe-mode/tray/menu** — Runtime orchestrator managing the full application lifecycle.
- **BootConfig DI** — Dependency injection container initialized at boot, replacing hard-coded imports.
- **FsProvider/LoggerProvider** — Abstracted file system and logging behind provider interfaces.
- **3 shims removed** — Initial cleanup of legacy compatibility layers.
