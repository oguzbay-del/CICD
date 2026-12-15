/**
 * Dispatch one fresh subagent per plan task.
 * Uses Claude/MCP when configured; injects STM/LTM memory.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { assertValidEnvelope } from "../src/validate-envelope.js";
import { evaluateEnvelope } from "../src/decision-engine.js";
import { writeStateMeta } from "../src/state-meta.js";
import { createMemoryStoreFromEnv } from "../src/memory-redis.js";
import { createMcpBridge } from "../src/mcp-bridge.js";
import { runClaudeSubagent } from "../src/claude-subagent.js";
import type {
  AgentHandoffEnvelope,
  CodingPayload,
  TaskResult,
  WritingPlansPayload,
} from "../src/types.js";

function loadPlanEnvelope(path: string): AgentHandoffEnvelope {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  assertValidEnvelope(raw);
  if (raw.stage !== "writing_plans") {
    throw new Error(`Expected stage writing_plans, got ${raw.stage}`);
  }
  return raw;
}

async function main() {
  const planPath =
    process.env.PLAN_ENVELOPE_PATH ||
    join(process.cwd(), "examples", "handoff-envelope.writing_plans.json");
  const stateDir =
    process.env.STATE_DIR || join(process.cwd(), ".orchestrator-state");
  const taskId = process.env.TASK_ID;
  const runId = process.env.RUN_ID || crypto.randomUUID();

  if (!existsSync(stateDir)) mkdirSync(stateDir, { recursive: true });

  const memory = createMemoryStoreFromEnv(stateDir);
  const mcp = createMcpBridge();

  const planEnv = loadPlanEnvelope(planPath);
  const planPayload = planEnv.payload as WritingPlansPayload;
  const effectiveTaskId = taskId || planEnv.task_id;

  memory.put({
    id: `${runId}-plan-start`,
    scope: "stm",
    key: "plan-start",
    value: `Plan ${planEnv.parent_plan_id || planEnv.task_id} with ${planPayload.tasks.length} tasks`,
    run_id: runId,
    task_id: effectiveTaskId,
    tags: ["plan", "start"],
  });

  console.log(
    `Dispatching ${planPayload.tasks.length} subagent(s) backend=${process.env.SUBAGENT_BACKEND || "simulated"}`
  );

  const results: TaskResult[] = [];
  for (const task of planPayload.tasks) {
    console.log(`  → subagent for ${task.id}: ${task.title}`);
    const result = await runClaudeSubagent({
      task,
      plan: planPayload,
      runId,
      memory,
      mcp,
    });
    results.push(result);
  }

  const codingPayload: CodingPayload = {
    mode: "subagent_per_task",
    results,
    aggregate_commit_message: `feat: implement plan ${planEnv.parent_plan_id || planEnv.task_id}`,
  };

  const codingEnvelope: AgentHandoffEnvelope = {
    run_id: runId,
    task_id: effectiveTaskId,
    parent_plan_id: planEnv.parent_plan_id || planEnv.task_id,
    stage: "coding",
    status: "ok",
    handoff_to: "test_agent",
    metrics: {
      iteration: (planEnv.metrics.iteration || 0) + 1,
      max_iterations: planEnv.metrics.max_iterations,
      tokens_used: results.length * 4000,
      estimated_cost_usd: results.length * 0.08,
      duration_ms: results.length * 15000,
      budget_remaining_ratio: Math.max(
        0,
        planEnv.metrics.budget_remaining_ratio - results.length * 0.05
      ),
    },
    summary_md: `## Coding (subagent_per_task)\n\nCompleted ${results.length} tasks via ${process.env.SUBAGENT_BACKEND || "simulated"}.`,
    artifacts: results.flatMap((r) =>
      r.files_changed.map((f) => ({
        name: f.path,
        path_or_url: f.path,
        kind: "file" as const,
      }))
    ),
    open_risks: [],
    next_action: "Run tests and emit test_summary",
    payload: codingPayload,
  };

  assertValidEnvelope(codingEnvelope);
  const decision = evaluateEnvelope(codingEnvelope);
  console.log("Decision:", decision);

  writeFileSync(
    join(stateDir, "handoff-envelope.json"),
    JSON.stringify(codingEnvelope, null, 2) + "\n"
  );
  writeFileSync(
    join(stateDir, "decision.json"),
    JSON.stringify(decision, null, 2) + "\n"
  );
  writeStateMeta({
    stateDir,
    task_id: effectiveTaskId,
    run_id: runId,
    stage: "coding",
    parent_plan_id: codingEnvelope.parent_plan_id,
  });

  memory.put({
    id: `ltm-plan-style-${effectiveTaskId}`,
    scope: "ltm",
    key: "last-plan-task-count",
    value: String(planPayload.tasks.length),
    tags: ["planning", "stats"],
  });

  console.log(`✓ Coding envelope written to ${stateDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
