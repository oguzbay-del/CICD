/**
 * MCP (Model Context Protocol) bridge — context & capability layer.
 */

export type McpToolName =
  | "github.list_issues"
  | "github.get_pr"
  | "github.create_comment"
  | "docs.search"
  | "db.query";

export interface McpToolCall {
  tool: McpToolName;
  arguments: Record<string, unknown>;
}

export interface McpToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface McpBridge {
  available(): boolean;
  call(req: McpToolCall): Promise<McpToolResult>;
  listTools(): McpToolName[];
}

export class StubMcpBridge implements McpBridge {
  available(): boolean {
    return process.env.MCP_ENABLED === "true";
  }

  listTools(): McpToolName[] {
    if (!this.available()) return [];
    return [
      "github.list_issues",
      "github.get_pr",
      "github.create_comment",
      "docs.search",
    ];
  }

  async call(req: McpToolCall): Promise<McpToolResult> {
    if (!this.available()) {
      return { ok: false, error: "MCP not enabled (set MCP_ENABLED=true)" };
    }
    console.log(`[mcp-stub] ${req.tool}`, JSON.stringify(req.arguments));
    return { ok: true, data: { stub: true, tool: req.tool } };
  }
}

export function createMcpBridge(): McpBridge {
  return new StubMcpBridge();
}
