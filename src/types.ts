/**
 * Shared TypeScript types for multi-agent orchestration v2.
 * Mirrors schemas/agent-handoff-contract.v2.json
 * Incorporates Superpowers-inspired stages and task-level subagent flow.
 */

export type Stage =
  | "brainstorming"
  | "writing_plans"
  | "coding"
  | "test_summary"
  | "spec_review"
  | "quality_review"
  | "review";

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
  kind: "file" | "diff" | "test_report" | "diagram" | "plan" | "design_doc" | "other";
  description?: string;
}

export interface OpenRisk {
  id: string;
  severity: Severity;
  description: string;
  mitigation?: string;
}

/* ---------- Stage payloads ---------- */

export interface BrainstormingPayload {
  intent: string;
  design_summary: string;
  alternatives_considered: string[];
  open_questions: string[];
  design_doc_path?: string;
}

export interface PlanTask {
  id: string;
  title: string;
  description?: string;
  files: string[];
  verification: string[];
  depends_on?: string[];
  estimated_minutes: number;
  tdd_required?: boolean;
}

export interface WritingPlansPayload {
  goal: string;
  architecture: string;
  tech_stack: string[];
  spec_path?: string;
  tasks: PlanTask[];
}

export interface TaskResult {
  task_id: string;
  status: "ok" | "needs_revision" | "blocked";
  files_changed: Array<{
    path: string;
    action: "created" | "modified" | "deleted";
    lines_added?: number;
    lines_removed?: number;
  }>;
  commit_message: string;
  tests_added?: boolean;
  tdd_followed?: boolean;
  notes?: string;
  subagent_model?: string;
}

export interface CodingPayload {
  mode: "single" | "subagent_per_task";
  results: TaskResult[];
  aggregate_commit_message?: string;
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
  tdd_violations?: string[];
}

export interface ReviewFinding {
  task_id?: string;
  path?: string;
  line?: number;
  severity: "nit" | "suggestion" | "blocking";
  body: string;
  category?:
    | "spec_mismatch"
    | "missing_test"
    | "design"
    | "readability"
    | "security"
    | "performance"
    | "other";
}

export interface ReviewPayload {
  review_type: "spec_compliance" | "code_quality" | "full";
  decision: "approve" | "request_changes" | "comment";
  findings: ReviewFinding[];
  overall_quality?: "excellent" | "good" | "acceptable" | "poor";
  tasks_reviewed?: string[];
}

export type StagePayload =
  | BrainstormingPayload
  | WritingPlansPayload
  | CodingPayload
  | TestSummaryPayload
  | ReviewPayload;

export interface AgentHandoffEnvelope {
  run_id: string;
  task_id: string;
  parent_plan_id?: string;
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
  updated_at: string;
  pr_number?: number | null;
  pr_state?: "open" | "closed" | "merged" | null;
  parent_plan_id?: string | null;
}

export interface DecisionResult {
  final_status: Status;
  handoff_to: string;
  reason: string;
  override_applied: boolean;
  force_human: boolean;
  /** When coding mode is subagent_per_task, which task ids need rework */
  tasks_needing_revision?: string[];
}
