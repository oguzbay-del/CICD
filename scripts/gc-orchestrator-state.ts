/**
 * Garbage-collects stale task state from the orchestrator-state branch.
 *
 * Rules (from the multi-agent design):
 * - Delete state for PRs that are closed or merged
 * - Delete state older than RETENTION_DAYS (default 14)
 * - Supports --dry-run
 *
 * Intended to be run by the weekly-state-gc.yml GitHub Action.
 */

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface StateMeta {
  updated_at?: string;
  pr_number?: number | null;
  task_id?: string;
  run_id?: string;
  stage?: string;
}

function runGit(args: string[], cwd?: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function daysAgo(iso: string): number {
  const then = new Date(iso).getTime();
  const now = Date.now();
  return (now - then) / (1000 * 60 * 60 * 24);
}

async function main() {
  const repoFull = process.env.REPO_FULL || process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const stateBranch = process.env.STATE_BRANCH || "orchestrator-state";
  const retentionDays = Number(process.env.RETENTION_DAYS || "14");
  const dryRun = (process.env.DRY_RUN || "false").toLowerCase() === "true";

  if (!repoFull || !token) {
    console.error("REPO_FULL and GH_TOKEN (or GITHUB_TOKEN) are required");
    process.exit(1);
  }

  console.log(`GC starting – retention=${retentionDays}d, dryRun=${dryRun}, branch=${stateBranch}`);

  // Clone only the state branch into a temp dir
  const tmp = mkdtempSync(join(tmpdir(), "orch-gc-"));
  const remote = `https://x-access-token:${token}@github.com/${repoFull}.git`;

  try {
    runGit(["clone", "--branch", stateBranch, "--single-branch", "--depth", "1", remote, tmp]);
  } catch (err) {
    console.log(`Branch ${stateBranch} does not exist yet or is empty – nothing to clean.`);
    process.exit(0);
  }

  const stateRoot = join(tmp, "state");
  if (!existsSync(stateRoot)) {
    console.log("No state/ directory found.");
    process.exit(0);
  }

  const taskDirs = readdirSync(stateRoot).filter((name) => {
    const full = join(stateRoot, name);
    return statSync(full).isDirectory();
  });

  console.log(`Found ${taskDirs.length} task state directories`);

  const toDelete: string[] = [];

  for (const taskId of taskDirs) {
    const taskPath = join(stateRoot, taskId);
    const metaPath = join(taskPath, "meta.json");

    let meta: StateMeta | null = null;
    if (existsSync(metaPath)) {
      try {
        meta = JSON.parse(readFileSync(metaPath, "utf8"));
      } catch {
        // treat as very old / corrupt
      }
    }

    let shouldDelete = false;
    let reason = "";

    // Age-based
    if (meta?.updated_at) {
      const age = daysAgo(meta.updated_at);
      if (age > retentionDays) {
        shouldDelete = true;
        reason = `older than ${retentionDays} days (${age.toFixed(1)}d)`;
      }
    } else {
      // No meta → treat as stale
      shouldDelete = true;
      reason = "missing or invalid meta.json";
    }

    // PR state based (if we can resolve it)
    if (!shouldDelete && meta?.pr_number) {
      try {
        // Use gh cli if available, otherwise skip PR check
        const prJson = execFileSync(
          "gh",
          ["pr", "view", String(meta.pr_number), "--json", "state", "--repo", repoFull],
          { encoding: "utf8", env: { ...process.env, GH_TOKEN: token } }
        );
        const pr = JSON.parse(prJson);
        if (pr.state === "CLOSED" || pr.state === "MERGED") {
          shouldDelete = true;
          reason = `PR #${meta.pr_number} is ${pr.state}`;
        }
      } catch {
        // gh not available or PR gone – leave it
      }
    }

    if (shouldDelete) {
      console.log(`  DELETE  state/${taskId}  (${reason})`);
      toDelete.push(taskPath);
    } else {
      console.log(`  KEEP    state/${taskId}`);
    }
  }

  if (toDelete.length === 0) {
    console.log("Nothing to delete.");
    process.exit(0);
  }

  if (dryRun) {
    console.log(`[dry-run] Would delete ${toDelete.length} directories. Exiting.`);
    process.exit(0);
  }

  // Actually delete and push
  for (const dir of toDelete) {
    rmSync(dir, { recursive: true, force: true });
  }

  runGit(["config", "user.email", "orchestrator-bot@users.noreply.github.com"], tmp);
  runGit(["config", "user.name", "Orchestrator GC Bot"], tmp);
  runGit(["add", "-A"], tmp);

  const status = runGit(["status", "--porcelain"], tmp);
  if (!status) {
    console.log("No changes after deletion (unexpected).");
    process.exit(0);
  }

  runGit(["commit", "-m", `chore(gc): remove ${toDelete.length} stale task state(s)`], tmp);
  runGit(["push", "origin", stateBranch], tmp);

  console.log(`Successfully cleaned ${toDelete.length} task state directories.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
