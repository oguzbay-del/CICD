/**
 * Resumes an orchestration run after a human has approved or rejected
 * an escalated state.
 *
 * Typical flow:
 * 1. Orchestrator set status = escalated_to_human
 * 2. Human reviews artifacts + decision.json
 * 3. Human runs this script with --approve or --reject
 * 4. State is updated and the next agent is allowed to continue
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writeStateMeta } from "../src/state-meta";
import type { AgentHandoffEnvelope, DecisionResult } from "../src/types";

function usage() {
  console.log(`
Usage:
  npx tsx scripts/resume-from-human-approval.ts --task-dir <path> --approve
  npx tsx scripts/resume-from-human-approval.ts --task-dir <path> --reject [--reason "..."]

Options:
  --task-dir   Path to the task state directory (contains handoff-envelope.json)
  --approve    Mark the current stage as approved and allow handoff to continue
  --reject     Keep the run blocked / return to previous agent with a note
  --reason     Optional free-text reason (especially useful with --reject)
`);
  process.exit(1);
}

function parseArgs() {
  const args = process.argv.slice(2);
  let taskDir = "";
  let approve = false;
  let reject = false;
  let reason = "";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--task-dir") taskDir = args[++i];
    else if (args[i] === "--approve") approve = true;
    else if (args[i] === "--reject") reject = true;
    else if (args[i] === "--reason") reason = args[++i] || "";
  }

  if (!taskDir || (approve === reject)) {
    usage();
  }

  return { taskDir, approve, reject, reason };
}

function main() {
  const { taskDir, approve, reject, reason } = parseArgs();

  const envelopePath = join(taskDir, "handoff-envelope.json");
  if (!existsSync(envelopePath)) {
    console.error(`No handoff-envelope.json found in ${taskDir}`);
    process.exit(1);
  }

  const envelope = JSON.parse(readFileSync(envelopePath, "utf8")) as AgentHandoffEnvelope;

  if (approve) {
    // Human has signed off – restore a clean "ok" and let the original handoff continue
    envelope.status = "ok";
    envelope.requires_human_approval = false;
    envelope.summary_md += `\n\n---\n**Human approval granted** ${new Date().toISOString()}`;
    if (reason) envelope.summary_md += `\nReason: ${reason}`;

    const decision: DecisionResult = {
      final_status: "ok",
      handoff_to: envelope.handoff_to,
      reason: "Human approved the escalated state",
      override_applied: true,
      force_human: false,
    };

    writeFileSync(envelopePath, JSON.stringify(envelope, null, 2) + "\n");
    writeFileSync(join(taskDir, "decision.json"), JSON.stringify(decision, null, 2) + "\n");

    writeStateMeta({
      stateDir: taskDir,
      task_id: envelope.task_id,
      run_id: envelope.run_id,
      stage: envelope.stage,
    });

    console.log(`✓ Task ${envelope.task_id} approved. Next handoff → ${envelope.handoff_to}`);
  } else {
    // Reject – keep blocked and record the reason
    envelope.status = "blocked";
    envelope.handoff_to = "human";
    envelope.summary_md += `\n\n---\n**Human rejected** ${new Date().toISOString()}`;
    if (reason) envelope.summary_md += `\nReason: ${reason}`;

    const decision: DecisionResult = {
      final_status: "blocked",
      handoff_to: "human",
      reason: reason || "Human rejected the escalated state",
      override_applied: true,
      force_human: true,
    };

    writeFileSync(envelopePath, JSON.stringify(envelope, null, 2) + "\n");
    writeFileSync(join(taskDir, "decision.json"), JSON.stringify(decision, null, 2) + "\n");

    writeStateMeta({
      stateDir: taskDir,
      task_id: envelope.task_id,
      run_id: envelope.run_id,
      stage: envelope.stage,
    });

    console.log(`✓ Task ${envelope.task_id} remains blocked.`);
  }
}

main();
