# Agent Memory Model

Inspired by [redis-agent-memory-with-langgraph-demo](https://github.com/redis-developer/redis-agent-memory-with-langgraph-demo) and LangGraph Redis patterns.

## Two scopes

| Scope | Lifetime | Used for |
|-------|----------|----------|
| **STM (short-term)** | One orchestration run / PR | Current envelopes, open tasks, intermediate decisions, session context |
| **LTM (long-term)** | Cross-run, project lifetime | Coding conventions, past architectural decisions, preferred libraries, known pitfalls |

## Default backend

File-based store under `.orchestrator-state/memory/`:

```
.orchestrator-state/memory/
├── stm/<run_id>/<key>.json
└── ltm/<key>.json
```

See `src/memory.ts` (`FileMemoryStore`).

## Swap-in Redis later

The `MemoryStore` interface is intentionally small:

```ts
get(scope, key)
put(item)
list(scope, opts?)
search(scope, query)
```

A Redis Agent Memory or `langgraph-checkpoint-redis` adapter can implement the same interface without changing dispatch / decision code.

## Recommended usage in the loop

1. Before a stage agent runs → load STM for this `run_id` + relevant LTM (conventions, past decisions).
2. After the stage → write new STM events; extract durable facts into LTM (dedupe against already retrieved LTM).
3. On human escalation → STM is preserved so the human (or a later resume) has full context.

This mirrors the LangGraph turn pattern in the Redis demo:

1. Retrieve STM + LTM  
2. Inject into agent context  
3. Generate  
4. Write session events  
5. Extract + filter durable memories  
6. Persist LTM  
