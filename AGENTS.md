# AGENTS.md — Project Rules for Coding Agents

This file is the **rules and memory center** for any coding agent (Claude Code, Cursor, OpenHands, etc.) working in this repository.

Read it at the start of every session.

---

## Project identity

- **Name:** Multi-Agent CI/CD Orchestration
- **Purpose:** Contract-first multi-agent E2E development pipeline with handoff envelopes, decision engine, STM/LTM memory, and GitHub-native reporting.
- **Stack:** TypeScript (Node ≥ 20), Ajv, GitHub Actions. Optional: Claude API / MCP, Redis Agent Memory.

## Mandatory workflow

Agents MUST follow this stage order and must not skip to code:

1. `brainstorming` — extract intent, produce design summary  
2. `writing_plans` — bite-sized tasks (≤ 15 min each) with exact file paths + verification  
3. `coding` — prefer `subagent_per_task` mode; one fresh context per task  
4. `test_summary` — real test results; TDD violations are failures  
5. `spec_review` — does implementation match the plan?  
6. `quality_review` — code quality, security, readability  
7. Human gate when `requires_human_approval` or escalated  

All communication between stages is via validated **handoff envelopes** (`schemas/agent-handoff-contract.v2.json`).

## Coding standards

- TypeScript strict mode  
- Prefer small, pure functions; no silent catch-all  
- Every coding task that is not schema/docs-only: **RED → GREEN → REFACTOR**  
- Do not invent APIs that are not in the plan  
- Commit messages: conventional (`feat:`, `fix:`, `docs:`, `chore:`)

## Test commands

```bash
npm ci
npm run build
npx tsx scripts/dispatch-subagents.ts   # when a writing_plans envelope exists
npx tsx scripts/report-to-pr.ts         # needs GH_TOKEN + PR context
```

## Key paths

| Path | Role |
|------|------|
| `schemas/agent-handoff-contract.v2.json` | Source of truth for envelopes |
| `src/decision-engine.ts` | Safe defaults + escalation |
| `src/memory.ts` | STM / LTM store interface |
| `scripts/dispatch-subagents.ts` | Per-task subagent runner |
| `scripts/setup-worktree.ts` | Isolated worktree |
| `scripts/report-to-pr.ts` | PR comment + status checks |
| `docs/MEMORY.md` | Memory model |

## Autonomy boundary

- Full autonomous loops (Claude Code CLI / OpenHands) may run through the stages above without human input **until** the decision engine sets `escalated_to_human`, `blocked`, or `requires_human_approval`.
- Visual review (Cursor Agent Mode / Windsurf) is preferred for architecture changes and final quality_review.

## MCP

When available, use MCP tools for:

- GitHub issues / PRs  
- Project docs (Context7 or repo docs)  
- Database / external services only when the plan explicitly requires them  

Do not call external systems outside the plan.

## Memory

- **STM:** current `run_id` — envelopes, open tasks, intermediate decisions  
- **LTM:** durable conventions, past decisions, known pitfalls  

Load STM + relevant LTM before each stage; write back after. See `docs/MEMORY.md`.
