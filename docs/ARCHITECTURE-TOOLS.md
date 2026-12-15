# Recommended Tooling Architecture

| Layer | Recommended tool | How we use it here |
|-------|------------------|--------------------|
| **Full autonomous executor** | Claude Code (CLI) or OpenHands | Runs the stage loop on a worktree. Reads `AGENTS.md` / `CLAUDE.md`. Stops on human escalation. |
| **Visual supervision & IDE** | Cursor (Agent Mode) or Windsurf | Human reviews diffs and final quality_review. |
| **Context & capability bridge** | MCP | `src/mcp-bridge.ts` — GitHub, docs, optional DB. |
| **Rules & memory center** | `AGENTS.md` + `CLAUDE.md` | Project root; loaded every session. |
| **Handoff contract** | Envelopes + decision engine | Source of truth between stages. |
| **Memory** | File STM/LTM; Redis later | `src/memory.ts` + `src/memory-redis.ts`. |

## Operator flow

1. Human or Claude Code starts goal → brainstorming + writing_plans.  
2. Claude Code / OpenHands runs dispatch-subagents (or full loop) in a worktree.  
3. Decision engine gates stages; may revise or escalate.  
4. report-to-pr posts status + comment.  
5. Human in Cursor/Windsurf handles escalations and merge.

## Env

| Variable | Purpose |
|----------|---------|
| `SUBAGENT_BACKEND` | `simulated` \| `claude` \| `mcp` |
| `ANTHROPIC_API_KEY` | For `claude` backend |
| `CLAUDE_MODEL` | Default sonnet |
| `MCP_ENABLED` | Enable MCP bridge |
| `MEMORY_BACKEND` | `file` \| `redis` |
| `REDIS_URL` / `AGENT_MEMORY_*` | Redis Agent Memory |
