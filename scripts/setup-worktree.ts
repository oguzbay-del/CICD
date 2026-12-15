/**
 * Create an isolated git worktree for a feature / PR run.
 * Mirrors Superpowers "using-git-worktrees" idea.
 *
 * Env / args:
 *   TASK_ID          used in branch name
 *   BASE_REF         default main
 *   WORKTREE_ROOT    default ../worktrees
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

function run(cmd: string, args: string[], cwd?: string): string {
  return execFileSync(cmd, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function main() {
  const taskId = process.env.TASK_ID || process.argv[2] || "feature";
  const baseRef = process.env.BASE_REF || "main";
  const worktreeRoot = resolve(
    process.env.WORKTREE_ROOT || join(process.cwd(), "..", "worktrees")
  );
  const branch = `orch/${taskId}`;
  const worktreePath = join(worktreeRoot, taskId);

  if (!existsSync(worktreeRoot)) {
    mkdirSync(worktreeRoot, { recursive: true });
  }

  try {
    run("git", ["fetch", "origin", baseRef]);
  } catch {
    // offline / no remote
  }

  if (existsSync(worktreePath)) {
    console.log(`Worktree already exists: ${worktreePath}`);
    console.log(`WORKTREE_PATH=${worktreePath}`);
    process.exit(0);
  }

  try {
    run("git", ["rev-parse", "--verify", branch]);
  } catch {
    run("git", ["branch", branch, `origin/${baseRef}`]);
  }

  run("git", ["worktree", "add", worktreePath, branch]);

  if (process.env.RUN_BASELINE === "true") {
    try {
      run("npm", ["ci"], worktreePath);
      run("npm", ["test", "--if-present"], worktreePath);
      console.log("Baseline tests passed in worktree");
    } catch (err) {
      console.warn("Baseline tests failed or not present:", err);
    }
  }

  console.log(`✓ Worktree ready at ${worktreePath} (branch ${branch})`);
  console.log(`WORKTREE_PATH=${worktreePath}`);
  console.log(`BRANCH=${branch}`);
}

main();
