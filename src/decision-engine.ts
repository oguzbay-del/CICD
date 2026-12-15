/**
 * Decision engine that applies safe defaults and escalation rules
 * on top of an agent-produced envelope.
 *
 * Key principle: never trust a self-declared "ok" when objective
 * signals (failed tests, secrets, budget, iteration limits) contradict it.
 */

import type { AgentHandoffEnvelope, DecisionResult, Status } from "./types";

export interface DecisionOptions {
  /** How many times schema validation has already failed for this task */
  schemaFailureCount?: number;
  /** Whether the previous two turns showed no meaningful progress */
  noProgressDetected?: boolean;
}

/**
 * Apply the safety and escalation rules defined in the multi-agent design.
 */
export function evaluateEnvelope(
  envelope: AgentHandoffEnvelope,
  options: DecisionOptions = {}
): DecisionResult {
  const {
    schemaFailureCount = 0,
    noProgressDetected = false,
  } = options;

  let status: Status = envelope.status;
  let handoffTo = envelope.handoff_to;
  let reason = "Agent declaration accepted";
  let overrideApplied = false;
  let forceHuman = false;

  // 1. Explicit security / irreversible flags
  if (envelope.secrets_exposed === true || envelope.requires_human_approval === true) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = "Security flag or explicit human-approval request detected";
    overrideApplied = true;
    forceHuman = true;
  }

  // 2. Budget exhausted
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

  // 4. No progress detected for two turns
  if (noProgressDetected) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = "No meaningful progress detected across recent turns";
    overrideApplied = true;
    forceHuman = true;
  }

  // 5. Schema failure handling
  if (schemaFailureCount >= 2) {
    status = "escalated_to_human";
    handoffTo = "human";
    reason = `Repeated schema validation failures (${schemaFailureCount})`;
    overrideApplied = true;
    forceHuman = true;
  } else if (schemaFailureCount === 1) {
    status = "needs_revision";
    handoffTo = envelope.handoff_to; // same role
    reason = "First schema validation failure – requesting one revision";
    overrideApplied = true;
  }

  // 6. Conflicting signals inside an otherwise "ok" envelope
  if (status === "ok") {
    // Test stage: any failed tests force revision
    if (envelope.stage === "test_summary") {
      const payload = envelope.payload as any;
      if (payload?.test_results?.failed > 0) {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = `status was "ok" but ${payload.test_results.failed} test(s) failed`;
        overrideApplied = true;
      }
    }

    // Review stage: blocking comments force revision
    if (envelope.stage === "review") {
      const payload = envelope.payload as any;
      const hasBlocking = payload?.comments?.some((c: any) => c.severity === "blocking");
      if (hasBlocking || payload?.review_decision === "request_changes") {
        status = "needs_revision";
        handoffTo = "coding_agent";
        reason = "Review contains blocking comments or explicit request_changes";
        overrideApplied = true;
      }
    }

    // High / critical open risks on an "ok" envelope
    const criticalRisks = envelope.open_risks.filter(
      (r) => r.severity === "critical" || r.severity === "high"
    );
    if (criticalRisks.length > 0) {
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
  };
}
