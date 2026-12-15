# CLAUDE.md

You are operating inside the **Multi-Agent CI/CD Orchestration** repository.

**Always read and follow `AGENTS.md` first.**

Summary for Claude Code / Claude API sessions:

1. Never jump to implementation. Stages are mandatory: brainstorming → writing_plans → coding → test_summary → spec_review → quality_review.
2. Emit only schema-valid handoff envelopes (`schemas/agent-handoff-contract.v2.json`).
3. Prefer `subagent_per_task` for coding; keep each subagent context minimal (task text + file list + verification only).
4. TDD is required unless the plan marks `tdd_required: false`.
5. On conflict between self-declared `status: ok` and objective signals (failed tests, blocking review, TDD skip), the decision engine wins.
6. Use MCP when configured for GitHub and docs; do not invent tools.
7. Persist STM/LTM via `src/memory.ts` (or Redis adapter when enabled).

For full rules, paths, and autonomy boundaries, see **AGENTS.md**.
