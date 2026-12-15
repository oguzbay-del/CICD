/**
 * Redis Agent Memory compatible adapter (stub).
 * MEMORY_BACKEND=file|redis
 */

import type { MemoryItem, MemoryScope, MemoryStore } from "./memory.js";
import { FileMemoryStore } from "./memory.js";

export class RedisMemoryStore implements MemoryStore {
  private fallback: FileMemoryStore;
  private enabled: boolean;

  constructor(stateDir: string) {
    this.fallback = new FileMemoryStore(
      `${stateDir.replace(/\/$/, "")}/memory-redis-fallback`
    );
    this.enabled = Boolean(
      process.env.REDIS_URL ||
        process.env.AGENT_MEMORY_SERVER_URL ||
        process.env.AGENT_MEMORY_API_KEY
    );
    if (this.enabled) {
      console.log(
        "[memory-redis] Redis env detected — stub still writes to file until client is wired"
      );
    }
  }

  get(scope: MemoryScope, key: string): MemoryItem | null {
    return this.fallback.get(scope, key);
  }

  put(
    item: Omit<MemoryItem, "created_at" | "updated_at"> & { created_at?: string }
  ): void {
    this.fallback.put(item);
  }

  list(
    scope: MemoryScope,
    opts?: { tag?: string; run_id?: string }
  ): MemoryItem[] {
    return this.fallback.list(scope, opts);
  }

  search(scope: MemoryScope, query: string): MemoryItem[] {
    return this.fallback.search(scope, query);
  }
}

export function createMemoryStoreFromEnv(stateDir: string): MemoryStore {
  const backend = (process.env.MEMORY_BACKEND || "file").toLowerCase();
  if (backend === "redis") {
    return new RedisMemoryStore(stateDir);
  }
  return new FileMemoryStore(`${stateDir.replace(/\/$/, "")}/memory`);
}
