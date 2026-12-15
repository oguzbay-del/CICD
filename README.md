# Multi-Agent CI/CD Orchestration System (v2)

A production-oriented **multi-agent orchestration framework** for end-to-end development, now extended with ideas from the [Superpowers](https://github.com/obra/superpowers) methodology.

Agents no longer jump straight into code. They follow a mandatory, contract-first pipeline:

```
brainstorming → writing_plans → coding (subagent per task)
       → test_summary → spec_review → quality_review → human
```

---

## What’s New in v2

| Feature | Description |
|---------|-------------|
| **brainstorming stage** | Forces intent extraction and a design summary before any plan |
| **writing_plans stage** | Bite-sized tasks (2–15 min) with exact file paths + verification steps |
| **subagent_per_task mode** | Fresh subagent context per plan task; results collected in one coding envelope |
| **Two-stage review** | `spec_review` (does it match the plan?) then `quality_review` (code quality) |
| **Stronger TDD rules** | Decision engine rejects coding results that skip RED-GREEN-REFACTOR |
| **Task-level revision** | Decision engine can return the list of task ids that need rework |

v1 schema and examples remain for reference; new work should use **v2**.

---

## Stage Flow

```
┌──────────────────┐
│  brainstorming   │  Intent + design doc
└────────┬─────────┘
         ▼
┌──────────────────┐
│  writing_plans   │  Goal, architecture, bite-sized tasks
└────────┬─────────┘
         ▼
┌──────────────────┐
│     coding       │  mode: single | subagent_per_task
│  (per-task results)
└────────┬─────────┘
         ▼
┌──────────────────┐
│  test_summary    │  Pass/fail + coverage + TDD violations
└────────┬─────────┘
         ▼
┌──────────────────┐
│   spec_review    │  Does implementation match the plan?
└────────┬─────────┘
         ▼
┌──────────────────┐
│  quality_review  │  Style, design, security, readability
└────────┬─────────┘
         ▼
┌──────────────────┐
│      review /    │  Final human gate
│      human       │
└──────────────────┘
```

---

## Handoff Envelope (v2)

Schema: `schemas/agent-handoff-contract.v2.json`

Core fields are unchanged from v1. New / enhanced fields:

| Field | Notes |
|-------|-------|
| `stage` | Now includes `brainstorming`, `writing_plans`, `spec_review`, `quality_review` |
| `parent_plan_id` | Links coding / review envelopes back to the plan |
| `payload` (writing_plans) | Rich `tasks[]` with `files`, `verification`, `estimated_minutes`, `tdd_required` |
| `payload` (coding) | `mode` + `results[]` (one entry per plan task, optional `subagent_model`) |
| `payload` (review*) | `review_type`: `spec_compliance` \| `code_quality` \| `full` + structured findings |

---

## Decision Engine Rules (v2 additions)

- **writing_plans**: any task > 15 min or zero tasks → `needs_revision`
- **coding** (`subagent_per_task`): any task result ≠ ok → `needs_revision` + list of task ids
- **coding**: `tdd_followed === false` or `tests_added === false` on a TDD-required task → `needs_revision`
- **test_summary**: failed tests or `tdd_violations` → `needs_revision`
- **spec_review / quality_review**: blocking findings or `request_changes` → `needs_revision` (optionally with task ids)
- Unchanged: secrets, budget, iteration limit, repeated schema failures still escalate to human

---

## Directory Layout

```
.
├── README.md
├── package.json
├── tsconfig.json
├── schemas/
│   ├── agent-handoff-contract.v1.json   (legacy)
│   └── agent-handoff-contract.v2.json   ← current
├── src/
│   ├── types.ts
│   ├── validate-envelope.ts
│   ├── decision-engine.ts
│   └── state-meta.ts
├── scripts/
│   ├── gc-orchestrator-state.ts
│   ├── run-stage-agent.ts
│   └── resume-from-human-approval.ts
├── examples/
│   ├── handoff-envelope.brainstorming.json
│   ├── handoff-envelope.writing_plans.json
│   ├── handoff-envelope.coding.json
│   ├── handoff-envelope.spec_review.json
│   └── handoff-envelope.quality_review.json
└── .github/workflows/
    ├── agent-orchestrator-pr.yml
    └── weekly-state-gc.yml
```

---

## Design Principles

1. **Contract-first** – Agents only communicate via validated envelopes.
2. **Design before code** – brainstorming + writing_plans are mandatory.
3. **Bite-sized tasks** – Junior-engineer-readable steps with verification.
4. **Fresh context per task** – Prefer `subagent_per_task` to avoid pollution.
5. **Two-stage review** – Spec compliance first, then code quality.
6. **Evidence over claims** – TDD and test results override self-declared “ok”.
7. **Human-in-the-loop** – Clear escalation paths; never silent failure.
8. **Auditable** – Every handoff carries metrics, risks, and artifacts.

---

## Getting Started

```bash
npm install
npm run build
```

Validate an example:

```bash
npx tsx -e "
  import { assertValidEnvelope } from './src/validate-envelope.ts';
  import env from './examples/handoff-envelope.writing_plans.json' assert { type: 'json' };
  assertValidEnvelope(env);
  console.log('valid');
"
```

---

## Credit

Workflow shape and philosophy heavily inspired by  
[obra/superpowers](https://github.com/obra/superpowers)  
(brainstorming → writing-plans → subagent-driven-development → two-stage review → TDD).

---

## License

MIT
