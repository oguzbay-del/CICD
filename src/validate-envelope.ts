/**
 * Validates an AgentHandoffEnvelope against the official JSON Schema.
 */

import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentHandoffEnvelope } from "./types";

const schemaPath = join(__dirname, "..", "schemas", "agent-handoff-contract.v1.json");
const schema = JSON.parse(readFileSync(schemaPath, "utf8"));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validate = ajv.compile(schema);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate a candidate envelope.
 * Returns a structured result instead of throwing.
 */
export function validateEnvelope(candidate: unknown): ValidationResult {
  const valid = validate(candidate);
  if (valid) {
    return { valid: true, errors: [] };
  }

  const errors =
    validate.errors?.map((e) => {
      const path = e.instancePath || "(root)";
      return `${path}: ${e.message}`;
    }) ?? ["Unknown validation error"];

  return { valid: false, errors };
}

/**
 * Type-guard style helper. Throws if invalid.
 */
export function assertValidEnvelope(candidate: unknown): asserts candidate is AgentHandoffEnvelope {
  const result = validateEnvelope(candidate);
  if (!result.valid) {
    throw new Error(
      `Invalid handoff envelope:\n${result.errors.map((e) => `  - ${e}`).join("\n")}`
    );
  }
}
