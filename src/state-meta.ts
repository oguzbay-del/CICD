/**
 * Helpers for reading and writing meta.json inside a task state directory.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Stage, StateMeta } from "./types";

export interface WriteStateMetaParams {
  stateDir: string;
  task_id: string;
  run_id: string;
  stage: Stage;
  pr_number?: number | null;
  pr_state?: "open" | "closed" | "merged" | null;
  parent_plan_id?: string | null;
}

export function writeStateMeta(params: WriteStateMetaParams): void {
  const {
    stateDir,
    task_id,
    run_id,
    stage,
    pr_number = null,
    pr_state = null,
    parent_plan_id = null,
  } = params;

  if (!existsSync(stateDir)) {
    mkdirSync(stateDir, { recursive: true });
  }

  const meta: StateMeta = {
    task_id,
    run_id,
    stage,
    updated_at: new Date().toISOString(),
    pr_number,
    pr_state,
    parent_plan_id,
  };

  const target = join(stateDir, "meta.json");
  writeFileSync(target, JSON.stringify(meta, null, 2) + "\n", "utf8");
}

export function readStateMeta(stateDir: string): StateMeta | null {
  const target = join(stateDir, "meta.json");
  if (!existsSync(target)) return null;

  try {
    const raw = readFileSync(target, "utf8");
    return JSON.parse(raw) as StateMeta;
  } catch {
    return null;
  }
}
