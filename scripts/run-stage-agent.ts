/**
 * Example stage runner.
 *
 * In a real deployment this script would:
 * 1. Load the previous handoff envelope (if any)
 * 2. Call the appropriate agent / model
 * 3. Validate the new envelope
 * 4. Run the decision engine
 * 5. Persist the result + update meta.json
 *
 * This file demonstrates the expected control flow.
 */

import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { assertValidEnvelope } from "../src/validate-envelope";
import { evaluateEnvelope } from "../src/decision-engine";
import { writeStateMeta } from "../src/state-meta";
import type { AgentHandoffEnvelope } from "../src/types";

async function main() {
  // --- Configuration (normally from env / CLI) ---
  const taskId = process.env.TASK_ID || "demo-task-001";
  const runId = process.env.RUN_ID || crypto.randomUUID();
  const stateDir = process.env.STATE_DIR || join(process.cwd(), ".orchestrator-state");
  const stage = (process.env.STAGE || "planning") as AgentHandoffEnvelope["stage"];

  if (!existsSync(stateDir)) {
    mkdirSync(stateDir, { recursive: true });
  }

  // -------------------------------------------------
  // In a real system the agent would produce this envelope.
  // Here we fabricate a valid example for demonstration.
  // -------------------------------------------------
  const envelope: AgentHandoffEnvelope = {
    run_id: runId,
    task_id: taskId,
    stage,
    status: "ok",
    handoff_to: stage === "planning" ? "coding_agent" : "review_agent",
    metrics: {
      iteration: 1,
      max_iterations: 8,
      tokens_used: 4200,
      estimated_cost_usd: 0.08,
      duration_ms: 12500,
      budget_remaining_ratio: 0.92,
    },
    summary_md: `## ${stage} stage completed\n\nDemo summary for task ${taskId}.`,
    artifacts: [
      {
        name: "plan.md",
        path_or_url: "artifacts/plan.md",
        kind: "file",
        description: "High-level plan produced by the planning agent",
      },
    ],
    open_risks: [],
    next_action: "Proceed to coding stage",
    payload:
      stage === "planning"
        ? {
            requirements: ["Implement multi-agent handoff", "Add schema validation"],
            architecture_notes: "Use strict JSON contracts between stages.",
            task_breakdown: [
              { id: "t1", title: "Define schema", owner_role: "planning_agent" },
              { id: "t2", title: "Implement decision engine", owner_role: "coding_agent" },
            ],
            estimated_complexity: "medium",
          }
        : {
            files_changed: [
              { path: "src/decision-engine.ts", action: "created", lines_added: 120 },
            ],
            commit_message: "feat: add decision engine with safe defaults",
            tests_added: true,
          },
  };

  // 1. Validate
  assertValidEnvelope(envelope);
  console.log("✓ Envelope is schema-valid");

  // 2. Decision engine
  const decision = evaluateEnvelope(envelope, {
    schemaFailureCount: 0,
    noProgressDetected: false,
  });

  console.log("Decision:", decision);

  // 3. Persist
  writeFileSync(
    join(stateDir, "handoff-envelope.json"),
    JSON.stringify(envelope, null, 2) + "\n"
  );

  writeFileSync(
    join(stateDir, "decision.json"),
    JSON.stringify(decision, null, 2) + "\n"
  );

  writeStateMeta({
    stateDir,
    task_id: taskId,
    run_id: runId,
    stage: envelope.stage,
  });

  console.log(`✓ State written to ${stateDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
