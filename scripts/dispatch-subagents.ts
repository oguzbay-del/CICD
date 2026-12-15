/**
 * Dispatch one fresh "subagent" per plan task (subagent_per_task mode).
 *
 * In production this would call Claude / another model via API or MCP.
 * Here we simulate the control flow: load writing_plans envelope →
 * for each task produce a TaskResult → assemble a coding envelope →
 * run decision engine → persist state.
 *
 * Env:
 *   PLAN_ENVELOPE_PATH  path to writing_plans handoff-envelope.json
 *   STATE_DIR           where to write coding envelope + decision
 *   TASK_ID / RUN_ID    optional overrides
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { assertValidEnvelope } from "../src/validate-envelope.js";
import { evaluateEnvelope } from "../src/decision-engine.js";
import { writeStateMeta } from "../src/state-meta.js";
import type {
  AgentHandoffEnvelope,
  CodingPayload,
  PlanTask,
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

/**
 * Placeholder for a real model call.
 * Replace with Claude/MCP invocation that receives only the task context.
 */
async function runSubagentForTask(
  task: PlanTask,
  plan: WritingPlansPayload,
  runId: string
): Promise<TaskResult> {
  const filesChanged = task.files.map((path) => ({
    path,
    action: "modified" as const,
    lines_added: 20,
    lines_removed: 5,
  }));

  return {
    task_id: task.id,
    status: "ok",
    files_changed: filesChanged,
    commit_message: `feat(${task.id}): ${task.title}`,
    tests_added: task.tdd_required !== false,
    tdd_followed: task.tdd_required !== false,
    notes: `Subagent completed task ${task.id} for run ${runId}`,
    subagent_model: process.env.SUBAGENT_MODEL || "simulated",
  };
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

  const planEnv = loadPlanEnvelope(planPath);
  const planPayload = planEnv.payload as WritingPlansPayload;
  const effectiveTaskId = taskId || planEnv.task_id;

  console.log(
    `Dispatching ${planPayload.tasks.length} subagent(s) for task_id=${effectiveTaskId}`
  );

  const results: TaskResult[] = [];
  for (const task of planPayload.tasks) {
    console.log(`  → subagent for ${task.id}: ${task.title}`);
    const result = await runSubagentForTask(task, planPayload, runId);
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
    summary_md: `## Coding (subagent_per_task)\n\nCompleted ${results.length} tasks.`,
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

  console.log(`✓ Coding envelope written to ${stateDir}`);
  if (decision.tasks_needing_revision?.length) {
    console.log(
      `⚠ Tasks needing revision: ${decision.tasks_needing_revision.join(", ")}`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
