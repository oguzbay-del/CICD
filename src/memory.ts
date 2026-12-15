/**
 * Lightweight agent memory layer inspired by Redis Agent Memory + LangGraph demos.
 *
 * Two scopes:
 *   STM (short-term)  – session / run scoped (current PR or orchestration run)
 *   LTM (long-term)   – durable project facts, conventions, past decisions
 *
 * Default backend is the filesystem under STATE_DIR.
 * Interface is deliberately small so a Redis / Redis Agent Memory adapter
 * can be swapped in later without changing callers.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";

export type MemoryScope = "stm" | "ltm";

export interface MemoryItem {
  id: string;
  scope: MemoryScope;
  key: string;
  value: string;
  tags?: string[];
  created_at: string;
  updated_at: string;
  run_id?: string;
  task_id?: string;
}

export interface MemoryStore {
  get(scope: MemoryScope, key: string): MemoryItem | null;
  put(item: Omit<MemoryItem, "created_at" | "updated_at"> & { created_at?: string }): void;
  list(scope: MemoryScope, opts?: { tag?: string; run_id?: string }): MemoryItem[];
  search(scope: MemoryScope, query: string): MemoryItem[];
}

function ensureDir(path: string) {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

export class FileMemoryStore implements MemoryStore {
  constructor(private root: string) {
    ensureDir(join(root, "stm"));
    ensureDir(join(root, "ltm"));
  }

  private pathFor(scope: MemoryScope, key: string, runId?: string): string {
    const safe = key.replace(/[^a-zA-Z0-9._-]/g, "_");
    if (scope === "stm") {
      const rid = runId || "default";
      ensureDir(join(this.root, "stm", rid));
      return join(this.root, "stm", rid, `${safe}.json`);
    }
    return join(this.root, "ltm", `${safe}.json`);
  }

  get(scope: MemoryScope, key: string, runId?: string): MemoryItem | null {
    const p = this.pathFor(scope, key, runId);
    if (!existsSync(p)) return null;
    try {
      return JSON.parse(readFileSync(p, "utf8")) as MemoryItem;
    } catch {
      return null;
    }
  }

  put(
    item: Omit<MemoryItem, "created_at" | "updated_at"> & { created_at?: string }
  ): void {
    const now = new Date().toISOString();
    const existing = this.get(item.scope, item.key, item.run_id);
    const full: MemoryItem = {
      ...item,
      created_at: item.created_at || existing?.created_at || now,
      updated_at: now,
    };
    const p = this.pathFor(item.scope, item.key, item.run_id);
    writeFileSync(p, JSON.stringify(full, null, 2) + "\n");
  }

  list(
    scope: MemoryScope,
    opts: { tag?: string; run_id?: string } = {}
  ): MemoryItem[] {
    const dir =
      scope === "stm"
        ? join(this.root, "stm", opts.run_id || "default")
        : join(this.root, "ltm");
    if (!existsSync(dir)) return [];
    const items: MemoryItem[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const item = JSON.parse(
          readFileSync(join(dir, name), "utf8")
        ) as MemoryItem;
        if (opts.tag && !(item.tags || []).includes(opts.tag)) continue;
        items.push(item);
      } catch {
        // skip
      }
    }
    return items;
  }

  search(scope: MemoryScope, query: string): MemoryItem[] {
    const q = query.toLowerCase();
    return this.list(scope).filter(
      (i) =>
        i.key.toLowerCase().includes(q) ||
        i.value.toLowerCase().includes(q) ||
        (i.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }
}

export function createMemoryStore(stateDir: string): MemoryStore {
  return new FileMemoryStore(join(stateDir, "memory"));
}
