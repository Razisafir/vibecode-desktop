# Contributing to VibeCode Desktop

**Version:** 1.0.0
**Last updated:** 2025-05-28

Thank you for contributing to VibeCode Desktop — an AI-Native Desktop Operating
Environment. This document describes how to set up your development environment,
the code style and conventions we follow, and the requirements for submitting
a pull request.

---

## Table of Contents

1. [Development Environment Setup](#development-environment-setup)
2. [Project Structure](#project-structure)
3. [Code Style and Conventions](#code-style-and-conventions)
4. [Import Wall Rules](#import-wall-rules)
5. [Testing Requirements](#testing-requirements)
6. [PR Checklist](#pr-checklist)
7. [Agent Collaboration Model](#agent-collaboration-model)

---

## Development Environment Setup

### Prerequisites

- **Node.js** >= 18.x (LTS recommended)
- **npm** >= 9.x
- **Git** >= 2.40
- **Electron** — installed as a project dependency

### Setup Steps

```bash
# Clone the repository
git clone https://github.com/vibecode/vibecode-desktop.git
cd vibecode-desktop

# Install dependencies
npm install

# Build the project
npm run build

# Run in development mode
npm run dev

# Run tests
npm test
```

### Environment Variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `VIBECODE_MAX_WINDOWS` | Override maximum window count | `10` |
| `VIBECODE_NO_SESSION_RESTORE` | Disable window session restoration | `false` |
| `VIBECODE_WINDOW_SESSION_PATH` | Override window session storage directory | `{userData}/window-sessions` |

---

## Project Structure

VibeCode is organized into a layered architecture with strict dependency boundaries:

```
src/system/
├── kernel/        (6 modules — always eager)
├── runtime/       (7 modules — eager + lazy-window)
├── supervision/   (5 modules — lazy-ready)
├── observability/ (5 modules — lazy-idle)
├── plugins/       (4 modules — lazy-ready)
└── window/        (4 modules — eager + lazy-ready)
```

**Key principle**: Upper layers may import from Kernel only (or from their own
group). Cross-layer imports between upper layers are forbidden. See the Import
Wall Rules section below.

---

## Code Style and Conventions

### TypeScript

- **Strict mode**: All files must compile under `--strict`. No `any`, no `@ts-ignore`
  except in explicitly marked escape hatches.
- **Branded types**: Use branded types for domain identifiers (`PluginId`, `WindowId`,
  `TimestampMs`, `IpcChannelName`). Never pass a bare `string` or `number` where a
  branded type is expected.
- **Discriminated unions**: Use discriminated unions for state types. Make illegal
  states unrepresentable at the type level.
- **Error classes**: All errors must extend `VibeCodeError` with a namespaced error
  code (e.g., `KERNEL_001`, `IPC_042`, `PLUGIN_107`).

### Naming Conventions

- **Files**: kebab-case (`window-manager.ts`, `plugin-sandbox.ts`)
- **Classes**: PascalCase (`WindowManager`, `PluginSandbox`)
- **Interfaces**: PascalCase with `I` prefix only for truly abstract contracts
  (`IpcHandler`); otherwise no prefix (`PluginAPIv1`)
- **Types**: PascalCase (`AppState`, `WindowRole`, `TrustLevel`)
- **Constants**: UPPER_SNAKE_CASE (`MAX_WINDOWS`, `DEFAULT_IPC_TIMEOUT_MS`)
- **IPC channels**: `<domain>:<verb>` (e.g., `workspace:open`, `terminal:create`)

### Module Pattern

Every module follows this structure:

```typescript
// 1. Imports (Kernel only for upper layers)
import { getConfig } from '../kernel/config';
import { createLogger } from '../kernel/logger';

// 2. Type definitions (or import from kernel/types.ts)
interface ModuleState { /* ... */ }

// 3. Implementation
class ModuleService {
  private logger = createLogger('module-name');

  constructor(private config: ConfigService) {}

  async init(): Promise<void> { /* ... */ }
}

// 4. Export (single service instance via DI)
export function registerModuleService(container: DIContainer): void {
  container.register<ModuleService>('moduleService', {
    factory: () => new ModuleService(container.resolve('config')),
    lifecycle: 'lazy-singleton',
    priority: 'lazy-ready',
  });
}
```

---

## Import Wall Rules

**This is the most important section. Read it before writing any code.**

VibeCode enforces strict import boundaries using a custom ESLint rule
(`no-cross-layer-import`). Violations are compile-time errors — they will fail
the CI pipeline and block your PR.

### Allowed Import Directions

| From | To | Allowed |
|------|----|---------|
| Runtime | Kernel | YES |
| Supervision | Kernel | YES |
| Observability | Kernel | YES |
| Plugins | Kernel | YES (config, di only) |
| Plugins | Plugins (same group) | YES |
| Window | Kernel | YES (config, logging, di) |
| Window | Window (same group) | YES |
| Kernel | Any upper layer | **NO** |
| Runtime | Supervision | **NO** |
| Runtime | Observability | **NO** |
| Runtime | Plugins | **NO** |
| Any upper | Any other upper | **NO** |

### How to Access Cross-Layer Services

If a module in one upper layer needs a service from another upper layer, it must
access it through the DI container:

```typescript
// WRONG — direct import across layers
import { CrashRecoveryService } from '../supervision/crash-recovery';

// CORRECT — access via DI container
const crashRecovery = container.resolve<CrashRecoveryService>('crashRecovery');
```

### Enforcement

The import wall is enforced by:

1. **ESLint custom rule** (`no-cross-layer-import`) — runs in `ci.yml`
2. **Code review** — reviewers check for violations
3. **Type system** — Kernel types are the only shared types across layers

---

## Testing Requirements

### Unit Tests

Every module must have unit tests covering:

- Happy path for all public methods
- Error handling for all error conditions
- State transitions (if the module manages state)
- Edge cases (empty inputs, boundary values, concurrent access)

**Location**: `src/system/<layer>/<module>.test.ts`

**Framework**: Jest

**Coverage requirement**: ≥80% line coverage on `kernel/` modules.

### Integration Tests

Integration tests verify cross-module interactions:

- Boot sequence completes within performance budgets
- State transitions are consistent across layers
- IPC communication works between main and renderer
- Plugin activation and deactivation works end-to-end
- Window lifecycle transitions are correct

**Location**: `tests/integration/`

**Framework**: Jest

### Running Tests

```bash
# Run all unit tests
npm test

# Run integration tests
npm run test:integration

# Run with coverage
npm run test:coverage

# Run a specific test file
npx jest src/system/kernel/config.test.ts
```

### Test Naming

```
describe('ModuleName', () => {
  describe('methodName', () => {
    it('should do X when Y', () => { /* ... */ });
    it('should throw Z when input is invalid', () => { /* ... */ });
  });
});
```

---

## PR Checklist

Before submitting a pull request, verify ALL of the following:

- [ ] `tsc --noEmit` produces 0 errors
- [ ] `eslint src/` produces 0 errors
- [ ] No cross-layer import violations
- [ ] All 213+ existing tests still pass
- [ ] New code has unit tests (≥80% coverage on kernel/ changes)
- [ ] No legacy brand references ("VS Code fork", "VS Code-grade")
- [ ] No high-severity dependency vulnerabilities introduced
- [ ] BootConfig changes are documented in repository-map.md
- [ ] New IPC channels follow the `<domain>:<verb>` naming convention
- [ ] Error classes extend `VibeCodeError` with namespaced error codes
- [ ] New modules follow the Module Pattern described above
- [ ] Documentation updated if architecture changes

### CI Pipeline

Your PR will be automatically validated by `ci.yml`, which runs:

1. ESLint (including import wall check)
2. TypeScript compilation (strict mode)
3. Unit tests (213+ tests)
4. Integration tests
5. Coverage gate (≥80% on kernel/)

If any step fails, the PR cannot be merged.

---

## Agent Collaboration Model

VibeCode's architecture was developed using a 4-agent collaboration pattern.
If you are continuing development with this model, here is how the agents
are organized:

| Agent | Role | Focus |
|-------|------|-------|
| **Alpha** | The Architect | Kernel, runtime, supervision, observability layers |
| **Beta** | The Refiner | Type safety, brand correction, service extraction |
| **Gamma** | The Optimizer | Performance optimization, lazy initialization, IPC batching |
| **Delta** | The Integrator | Documentation, cross-module consistency, release infrastructure |

### Agent Protocol

1. Each agent reads `AGENT_NOTES.md` before starting work
2. Each agent appends their work record to `AGENT_NOTES.md` after completion
3. Agents do not modify source code outside their focus area without coordination
4. Documentation updates are always the responsibility of Agent Delta
5. Architecture-altering decisions require sign-off from at least two agents

### Phase Completion Protocol

When a phase is complete:

1. Update all documentation files to the new version
2. Add a CHANGELOG.md entry
3. Append to AGENT_NOTES.md
4. Commit with message: `docs(phaseN): architecture vN.0 — <description>`
5. Push to main with verification

---

*This document is part of the VibeCode Desktop IDE v12.0 FINAL documentation set.*
