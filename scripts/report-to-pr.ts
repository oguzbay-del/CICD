/**
 * Post a PR comment with the latest envelope summary + decision,
 * and set a commit status check (success / failure / pending).
 *
 * Requires: GH_TOKEN, GITHUB_REPOSITORY (owner/repo),
 *           optional PR_NUMBER, SHA, STATE_DIR
 */

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

interface Decision {
  final_status: string;
  handoff_to: string;
  reason: string;
  override_applied: boolean;
  force_human: boolean;
  tasks_needing_revision?: string[];
}

interface Envelope {
  stage: string;
  status: string;
  summary_md: string;
  task_id: string;
  run_id: string;
  metrics?: { estimated_cost_usd?: number; iteration?: number };
}

function gh(args: string[]): string {
  return execFileSync("gh", args, {
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY || process.env.REPO_FULL;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const stateDir =
    process.env.STATE_DIR || join(process.cwd(), ".orchestrator-state");
  const prNumber = process.env.PR_NUMBER;
  const sha = process.env.SHA || process.env.GITHUB_SHA;

  if (!repo || !token) {
    console.error("GITHUB_REPOSITORY and GH_TOKEN are required");
    process.exit(1);
  }

  const envelopePath = join(stateDir, "handoff-envelope.json");
  const decisionPath = join(stateDir, "decision.json");

  if (!existsSync(envelopePath) || !existsSync(decisionPath)) {
    console.error("Missing handoff-envelope.json or decision.json in STATE_DIR");
    process.exit(1);
  }

  const envelope = JSON.parse(readFileSync(envelopePath, "utf8")) as Envelope;
  const decision = JSON.parse(readFileSync(decisionPath, "utf8")) as Decision;

  const ok =
    decision.final_status === "ok" &&
    !decision.force_human &&
    decision.final_status !== "blocked";

  const statusState = decision.force_human
    ? "pending"
    : ok
      ? "success"
      : "failure";

  const description = decision.reason.slice(0, 140);

  if (sha) {
    try {
      gh([
        "api",
        "-X",
        "POST",
        `repos/${repo}/statuses/${sha}`,
        "-f",
        `state=${statusState}`,
        "-f",
        `context=orchestrator/${envelope.stage}`,
        "-f",
        `description=${description}`,
      ]);
      console.log(`✓ Status check set: ${statusState} (orchestrator/${envelope.stage})`);
    } catch (err) {
      console.warn("Failed to set status check:", err);
    }
  }

  if (prNumber) {
    const body = [
      `### Orchestrator — \`${envelope.stage}\``,
      ``,
      `**Decision:** \`${decision.final_status}\` → handoff \`${decision.handoff_to}\``,
      `**Reason:** ${decision.reason}`,
      decision.tasks_needing_revision?.length
        ? `**Tasks needing revision:** ${decision.tasks_needing_revision.join(", ")}`
        : null,
      ``,
      `<details><summary>Summary</summary>`,
      ``,
      envelope.summary_md,
      ``,
      `</details>`,
      ``,
      `Run: \`${envelope.run_id}\` · Task: \`${envelope.task_id}\` · Iteration: ${envelope.metrics?.iteration ?? "?"} · Est. cost: $${envelope.metrics?.estimated_cost_usd ?? "?"}`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      gh(["pr", "comment", prNumber, "--repo", repo, "--body", body]);
      console.log(`✓ Comment posted on PR #${prNumber}`);
    } catch (err) {
      console.warn("Failed to post PR comment:", err);
    }
  } else {
    console.log("No PR_NUMBER — skipped comment");
  }
}

main();
