/**
 * Shared TypeScript types for the multi-agent orchestration system.
 * These mirror the JSON Schema in schemas/agent-handoff-contract.v1.json
 */

export type Stage = "planning" | "coding" | "test_summary" | "review";

export type Status = "ok" | "needs_revision" | "blocked" | "escalated_to_human";

export type Severity = "low" | "medium" | "high" | "critical";

export interface Metrics {
  iteration: number;
  max_iterations: number;
  tokens_used: number;
  estimated_cost_usd: number;
  duration_ms: number;
  budget_remaining_ratio: number;
}

export interface Artifact {
  name: string;
  path_or_url: string;
  kind: "file" | "diff" | "test_report" | "diagram" | "other";
  description?: string;
}

export interface OpenRisk {
  id: string;
  severity: Severity;
  description: string;
  mitigation?: string;
}

export interface PlanningPayload {
  requirements: string[];
  architecture_notes: string;
  task_breakdown: Array<{
    id: string;
    title: string;
    owner_role: string;
    depends_on?: string[];
  }>;
  estimated_complexity: "low" | "medium" | "high" | "very_high";
}

export interface CodingPayload {
  files_changed: Array<{
    path: string;
    action: "created" | "modified" | "deleted";
    lines_added?: number;
    lines_removed?: number;
  }>;
  commit_message: string;
  tests_added: boolean;
  notes?: string;
}

export interface TestSummaryPayload {
  test_results: {
    passed: number;
    failed: number;
    skipped: number;
    details?: string;
  };
  coverage_percent: number;
  flaky_tests?: string[];
}

export interface ReviewPayload {
  review_decision: "approve" | "request_changes" | "comment";
  comments: Array<{
    path: string;
    line?: number;
    body: string;
    severity: "nit" | "suggestion" | "blocking";
  }>;
  overall_quality?: "excellent" | "good" | "acceptable" | "poor";
}

export type StagePayload =
  | PlanningPayload
  | CodingPayload
  | TestSummaryPayload
  | ReviewPayload;

export interface AgentHandoffEnvelope {
  run_id: string;
  task_id: string;
  stage: Stage;
  status: Status;
  handoff_to: string;
  metrics: Metrics;
  summary_md: string;
  artifacts: Artifact[];
  open_risks: OpenRisk[];
  next_action: string;
  payload: StagePayload;
  secrets_exposed?: boolean;
  requires_human_approval?: boolean;
}

export interface StateMeta {
  task_id: string;
  run_id: string;
  stage: Stage;
  updated_at: string; // ISO 8601
  pr_number?: number | null;
  pr_state?: "open" | "closed" | "merged" | null;
}

export interface DecisionResult {
  final_status: Status;
  handoff_to: string;
  reason: string;
  override_applied: boolean;
  force_human: boolean;
}
