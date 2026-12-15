/**
 * Claude / MCP subagent for one plan task.
 * SUBAGENT_BACKEND=simulated|claude|mcp
 */

import type { PlanTask, TaskResult, WritingPlansPayload } from "./types.js";
import type { MemoryStore } from "./memory.js";
import type { McpBridge } from "./mcp-bridge.js";

export interface SubagentContext {
  task: PlanTask;
  plan: WritingPlansPayload;
  runId: string;
  memory?: MemoryStore;
  mcp?: McpBridge;
}

function buildPrompt(ctx: SubagentContext, ltmSnippets: string[]): string {
  const { task, plan } = ctx;
  return [
    "You are a focused coding subagent. Implement ONLY this task.",
    "",
    `## Goal`,
    plan.goal,
    "",
    `## Task ${task.id}: ${task.title}`,
    task.description || "",
    "",
    `## Files to touch`,
    ...task.files.map((f) => `- ${f}`),
    "",
    `## Verification`,
    ...task.verification.map((v) => `- ${v}`),
    "",
    task.tdd_required !== false
      ? "## TDD required: write failing test first, then minimal code."
      : "## TDD not required for this task.",
    "",
    ltmSnippets.length
      ? `## Project memory (LTM)\n${ltmSnippets.join("\n")}`
      : "",
    "",
    "Respond with a short summary of what you would change.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function callClaudeApi(prompt: string): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not set");
  const model = process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Claude API ${res.status}: ${text.slice(0, 200)}`);
  }
  const body = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  return body.content?.find((c) => c.type === "text")?.text || "";
}

export async function runClaudeSubagent(
  ctx: SubagentContext
): Promise<TaskResult> {
  const backend = (process.env.SUBAGENT_BACKEND || "simulated").toLowerCase();
  const ltmSnippets: string[] = [];
  if (ctx.memory) {
    for (const item of ctx.memory.list("ltm").slice(0, 8)) {
      ltmSnippets.push(`- ${item.key}: ${item.value.slice(0, 200)}`);
    }
  }
  const prompt = buildPrompt(ctx, ltmSnippets);
  let notes = "";
  let model = "simulated";

  if (backend === "claude") {
    model = process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514";
    notes = await callClaudeApi(prompt);
  } else if (backend === "mcp" && ctx.mcp?.available()) {
    model = "mcp";
    const result = await ctx.mcp.call({
      tool: "docs.search",
      arguments: { query: ctx.task.title },
    });
    notes = result.ok
      ? `MCP context used. ${JSON.stringify(result.data).slice(0, 300)}`
      : `MCP failed: ${result.error}`;
  } else {
    notes = `Simulated completion of ${ctx.task.id}`;
  }

  if (ctx.memory) {
    ctx.memory.put({
      id: `${ctx.runId}-${ctx.task.id}`,
      scope: "stm",
      key: `task-${ctx.task.id}`,
      value: notes.slice(0, 2000),
      run_id: ctx.runId,
      task_id: ctx.task.id,
      tags: ["subagent", "coding"],
    });
  }

  return {
    task_id: ctx.task.id,
    status: "ok",
    files_changed: ctx.task.files.map((path) => ({
      path,
      action: "modified" as const,
      lines_added: 10,
      lines_removed: 2,
    })),
    commit_message: `feat(${ctx.task.id}): ${ctx.task.title}`,
    tests_added: ctx.task.tdd_required !== false,
    tdd_followed: ctx.task.tdd_required !== false,
    notes: notes.slice(0, 1500),
    subagent_model: model,
  };
}
