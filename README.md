# Multi-Agent CI/CD Orchestration System

A production-oriented **multi-agent orchestration framework** for end-to-end (E2E) application development.  
It enables a lead orchestrator agent to plan, distribute work to specialized sub-agents (or external models), enforce strict handoff contracts, track budgets/iterations, and escalate safely to humans when needed.

This repository implements the design principles of a robust agent handoff system with:

- Strict JSON Schema contracts between stages
- Stage-aware payloads (`planning` → `coding` → `test_summary` → `review`)
- Safe defaults on conflicting signals
- State persistence on a dedicated `orchestrator-state` branch
- Automated garbage collection of stale task state
- Clear human escalation paths

---

## Architecture Overview

```
┌────────────────────────────────────────────────────────────┐
│                    Lead Orchestrator                        │
│  (plans, routes, validates envelopes, enforces budget)      │
└────────────┬────────────────────────────────┬────────────────┘
             │                               │
    ┌────────▼────────┐             ┌────────▼────────┐
    │  Planning Agent │             │  Coding Agent(s)│
    │  (high-reasoning│             │  (can be cheaper│
    │   model)        │             │   / faster models)
    └────────┬────────┘             └────────┬────────┘
             │                               │
             └──────────┬────────────────────┘
                        │
               ┌────────▼────────┐
               │  Test / Review  │
               │  Agents         │
               └────────┬────────┘
                        │
               ┌────────▼────────┐
               │ Human Escalation│
               │ (when required) │
               └─────────────────┘
```

### Core Concepts

| Concept | Description |
|---------|-------------|
| **Handoff Envelope** | The single source of truth passed between agents. Validated against a strict JSON Schema. |
| **Stage** | One of: `planning`, `coding`, `test_summary`, `review` |
| **Status** | `ok` · `needs_revision` · `blocked` · `escalated_to_human` |
| **Budget & Iteration Limits** | Prevent runaway costs and infinite loops |
| **Safe Defaults** | Conflicting signals (e.g. `status: ok` but tests failed) are forced to a more restrictive status |
| **State Branch** | All task state lives on `orchestrator-state` branch under `state/<task_id>/` |

---

## Handoff Envelope Contract

Every agent must produce a valid envelope. The schema lives at:

```
schemas/agent-handoff-contract.v1.json
```

### Required top-level fields

| Field | Type | Description |
|-------|------|-------------|
| `run_id` | string (uuid) | Unique identifier for the entire orchestration run |
| `task_id` | string | Stable task identifier (usually matches PR or issue number) |
| `stage` | enum | Current stage |
| `status` | enum | Outcome of this stage |
| `handoff_to` | string | Next agent role or `"human"` |
| `metrics` | object | Tokens, cost, duration, iteration count, etc. |
| `summary_md` | string | Human-readable markdown summary |
| `artifacts` | array | List of produced files / links |
| `open_risks` | array | Remaining risks |
| `next_action` | string | Recommended next step |
| `payload` | object | Stage-specific data (validated via `oneOf`) |

### Status Transition Rules (enforced by decision engine)

| Condition | Forced Status | Handoff |
|-----------|---------------|---------|
| Schema / type violation (first time) | `needs_revision` | Same agent |
| Repeated schema violation (≥ 2) | `escalated_to_human` | `human` |
| `iteration >= max_iterations` | `escalated_to_human` | `human` |
| Budget exhausted or no-progress (2 turns) | `blocked` or `escalated_to_human` | `human` |
| Security flag (`secrets_exposed`, irreversible action) | `escalated_to_human` | `human` |
| `status: ok` but tests failed / risks high | Override to `needs_revision` | Coding or Review agent |

---

## Directory Structure

```
.
├── README.md
├── package.json
├── tsconfig.json
├── schemas/
│   └── agent-handoff-contract.v1.json
├── src/
│   ├── types.ts                 # Shared TypeScript types
│   ├── validate-envelope.ts     # Schema validation
│   ├── state-meta.ts            # meta.json read/write helpers
│   └── decision-engine.ts       # Safe-default & escalation logic
├── scripts/
│   ├── gc-orchestrator-state.ts # Weekly cleanup of old state
│   ├── run-stage-agent.ts       # Example stage runner
│   └── resume-from-human-approval.ts
├── examples/
│   ├── handoff-envelope.planning.json
│   ├── handoff-envelope.coding.json
│   ├── handoff-envelope.test_summary.json
│   └── handoff-envelope.review.json
└── .github/workflows/
    ├── agent-orchestrator-pr.yml
    └── weekly-state-gc.yml
```

---

## State Persistence

All live task state is stored on the dedicated branch `orchestrator-state`:

```
orchestrator-state/
└── state/
    └── <task_id>/
        ├── handoff-envelope.json
        ├── progress-state.json
        ├── pr-ref.json
        ├── meta.json              # updated_at, stage, pr_number, run_id
        └── decision.json          # last decision engine output
```

`meta.json` is the key for garbage collection (age + PR status).

---

## Getting Started

```bash
npm install
npm run build
npm run validate:example   # validate example envelopes against the schema
```

### Running the garbage collector locally

```bash
npx tsx scripts/gc-orchestrator-state.ts --dry-run
```

---

## Design Principles (from the original multi-agent E2E design)

1. **Contract-first** – Agents communicate only through validated envelopes.
2. **Separation of concerns** – High-reasoning models for planning/review; faster/cheaper models for coding when appropriate.
3. **Human-in-the-loop by design** – Clear, forced escalation paths instead of silent failures.
4. **Budget & loop protection** – Hard limits on iterations and remaining budget ratio.
5. **Auditable** – Every handoff is a first-class artifact with metrics and risks.
6. **Idempotent state** – State lives on a dedicated branch and can be cleaned safely.

---

## Next Steps / Extension Points

- Wire real Claude / other model agents via MCP or API
- Add LangGraph or custom orchestrator loop
- Integrate with PR checks (require successful `review` stage before merge)
- Expand payload schemas for domain-specific artifacts

---

## License

MIT
