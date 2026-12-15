/**
 * Decision engine v2 – Superpowers-aware.
 *
 * - Enforces safe defaults on conflicting signals
 * - Supports task-level revision when coding mode = subagent_per_task
 * - Two-stage review: spec_compliance then code_quality
 * - Stronger TDD enforcement
 */

import type {
  AgentHandoffEnvelope,
  CodingPayload,
  DecisionResult,
  ReviewPayload,
  Status,
  TestSummaryPayload,
  WritingPlansPayload,
} from "./types";

export interface DecisionOptions {
  schemaFailureCount?: number;
  noProgressDetected?: boolean;
}

export function evaluateEnvelope(
  envelope: AgentHandoffEnvelope,
  options: DecisionOptions = {}
): DecisionResult {
  const { schemaFailureCount = 0, noProgressDetected = false } = options;

  let status: Status = envelope.status;
  let handoffTo = envelope.handoff_to;
  let reason = "Agent declaration accepted";
  let overrideApplied = false;
  let forceHuman = false;
  let tasksNeedingRevision: string[] = [];

  // 1. Security / irreversible
  if (envelope.secrets_exposed === true || envelope.requires_human_approval === true) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = "Security flag or explicit human-approval request";
    overrideApplied = true;
    forceHuman = true;
  }

  // 2. Budget
  if (envelope.metrics.budget_remaining_ratio <= 0) {
    status = "blocked";
    handoffTo = "human";
    reason = "Budget remaining ratio is zero or negative";
    overrideApplied = true;
    forceHuman = true;
  }

  // 3. Iteration limit
  if (envelope.metrics.iteration >= envelope.metrics.max_iterations) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = `Iteration limit reached (${envelope.metrics.iteration}/${envelope.metrics.max_iterations})`;
    overrideApplied = true;
    forceHuman = true;
  }

  // 4. No progress
  if (noProgressDetected) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = "No meaningful progress detected across recent turns";
    overrideApplied = true;
    forceHuman = true;
  }

  // 5. Schema failures
  if (schemaFailureCount >= 2) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = `Repeated schema validation failures (${schemaFailureCount})`;
    overrideApplied = true;
    forceHuman = true;
  } else if (schemaFailureCount === 1) {
    status = "needs_revision";
    handoffTo = envelope.handoff_to;
    reason = "First schema validation failure – requesting one revision";
    overrideApplied = true;
  }

  // 6. Stage-specific conflict rules (only when still "ok")
  if (status === "ok") {
    // --- writing_plans: every task must be bite-sized ---
    if (envelope.stage === "writing_plans") {
      const payload = envelope.payload as WritingPlansPayload;
      const oversized = payload.tasks.filter((t) => t.estimated_minutes > 15);
      if (oversized.length > 0) {
        status = "needs_revision";
        handoffTo = "planning_agent";
        reason = `${oversized.length} task(s) exceed 15 min – break them down further`;
        overrideApplied = true;
      }
      if (payload.tasks.length === 0) {
        status = "needs_revision";
        handoffTo = "planning_agent";
        reason = "writing_plans produced zero tasks";
        overrideApplied = true;
      }
    }

    // --- coding: task-level + TDD ---
    if (envelope.stage === "coding") {
      const payload = envelope.payload as CodingPayload;

      const failedTasks = payload.results.filter((r) => r.status !== "ok");
      if (failedTasks.length > 0) {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = `${failedTasks.length} task result(s) are not ok`;
        overrideApplied = true;
        tasksNeedingRevision = failedTasks.map((t) => t.task_id);
      }

      // TDD enforcement
      const tddSkippers = payload.results.filter(
        (r) => r.tdd_followed === false || r.tests_added === false
      );
      if (tddSkippers.length > 0 && status === "ok") {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = `${tddSkippers.length} task(s) skipped TDD or did not add tests`;
        overrideApplied = true;
        tasksNeedingRevision = [
          ...new Set([...tasksNeedingRevision, ...tddSkippers.map((t) => t.task_id)]),
        ];
      }
    }

    // --- test_summary ---
    if (envelope.stage === "test_summary") {
      const payload = envelope.payload as TestSummaryPayload;
      if (payload.test_results.failed > 0) {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = `status was "ok" but ${payload.test_results.failed} test(s) failed`;
        overrideApplied = true;
      }
      if (payload.tdd_violations && payload.tdd_violations.length > 0) {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = `TDD violations detected: ${payload.tdd_violations.join(", ")}`;
        overrideApplied = true;
      }
    }

    // --- reviews (spec / quality / full) ---
    if (
      envelope.stage === "spec_review" ||
      envelope.stage === "quality_review" ||
      envelope.stage === "review"
    ) {
      const payload = envelope.payload as ReviewPayload;
      const hasBlocking = payload.findings.some((f) => f.severity === "blocking");
      if (hasBlocking || payload.decision === "request_changes") {
        status = "needs_revision";
        handoffTo =
          envelope.stage === "spec_review" ? "coding_agent" : "coding_agent";
        reason = "Review contains blocking findings or explicit request_changes";
        overrideApplied = true;

        const taskIds = payload.findings
          .filter((f) => f.severity === "blocking" && f.task_id)
          .map((f) => f.task_id as string);
        if (taskIds.length) {
          tasksNeedingRevision = [...new Set(taskIds)];
        }
      }
    }

    // High / critical risks
    const criticalRisks = envelope.open_risks.filter(
      (r) => r.severity === "critical" || r.severity === "high"
    );
    if (criticalRisks.length > 0 && status === "ok") {
      status = "needs_revision";
      reason = `status was "ok" but ${criticalRisks.length} high/critical risk(s) remain open`;
      overrideApplied = true;
    }
  }

  return {
    final_status: status,
    handoff_to: handoffTo,
    reason,
    override_applied: overrideApplied,
    force_human: forceHuman,
    tasks_needing_revision:
      tasksNeedingRevision.length > 0 ? tasksNeedingRevision : undefined,
  };
}

/**
 * Recommended next stage after a successful envelope.
 * Implements the Superpowers-inspired linear flow + two-stage review.
 */
export function nextStage(current: AgentHandoffEnvelope["stage"]): string {
  const flow: Record<string, string> = {
    brainstorming: "writing_plans",
    writing_plans: "coding",
    coding: "test_summary",
    test_summary: "spec_review",
    spec_review: "quality_review",
    quality_review: "review",
    review: "human",
  };
  return flow[current] ?? "human";
}
