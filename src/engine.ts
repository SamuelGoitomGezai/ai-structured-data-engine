import type { Extractor } from "./extractor.js";
import {
  parseStructuredDataJson,
  type ValidationIssue
} from "./parseStructuredData.js";
import type { StructuredData } from "./schema.js";
import { normalizeIndustry, type IndustryNormalization } from "./industryNormalization.js";
import { checkBudgetEvidence, type BudgetEvidence } from "./budgetEvidence.js";

export const engineErrorCodes = [
  "empty_input", "input_too_large", "extraction_failed", "extraction_timeout",
  "output_too_large", "invalid_output"
] as const;

export const MAX_INPUT_CHARS = 10_000;
export const MAX_OUTPUT_CHARS = 100_000;
export type EngineOptions = { timeoutMs?: number; normalizeIndustry?: boolean; verifyBudgetEvidence?: boolean };

export type EngineResult =
  | { ok: true; data: StructuredData; rawData?: StructuredData; rawOutput?: string; normalization?: IndustryNormalization; budgetEvidence?: BudgetEvidence }
  | {
      ok: false;
      code: typeof engineErrorCodes[number];
      errors: ValidationIssue[];
      budgetEvidence?: BudgetEvidence;
      rawOutput?: string;
    };

/** Text -> provider -> JSON parsing -> runtime validation -> typed data. */
export async function runEngine(
  text: string,
  extractor: Extractor,
  options: EngineOptions = {}
): Promise<EngineResult> {
  const timeoutMs = options.timeoutMs ?? 5_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new RangeError("timeoutMs must be an integer between 1 and 60000");
  }
  if (text.length > MAX_INPUT_CHARS) {
    return {
      ok: false, code: "input_too_large",
      errors: [{ path: "$", message: `Input must not exceed ${MAX_INPUT_CHARS} characters` }]
    };
  }
  const input = text.trim();
  if (input.length === 0) {
    return {
      ok: false,
      code: "empty_input",
      errors: [{ path: "$", message: "Input text must not be empty" }]
    };
  }

  const controller = new AbortController();
  const timeout = Symbol("timeout");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let output: string | typeof timeout;
  try {
    output = await Promise.race([
      Promise.resolve().then(() => extractor.extract(input, { signal: controller.signal })),
      new Promise<typeof timeout>((resolve) => {
        timer = setTimeout(() => {
          // Resolve first so an abort-triggered rejection is still reported as a timeout.
          resolve(timeout);
          controller.abort();
        }, timeoutMs);
      })
    ]);
  } catch {
    // Keep provider errors separate from validation errors and avoid leaking details.
    return {
      ok: false,
      code: "extraction_failed",
      errors: [{ path: "$", message: "The extractor could not process this text" }]
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  if (output === timeout) {
    return {
      ok: false, code: "extraction_timeout",
      errors: [{ path: "$", message: "The extractor exceeded its time limit" }]
    };
  }
  if (output.length > MAX_OUTPUT_CHARS) {
    return {
      ok: false, code: "output_too_large",
      errors: [{ path: "$", message: `Output must not exceed ${MAX_OUTPUT_CHARS} characters` }]
    };
  }

  const result = parseStructuredDataJson(output);
  if (!result.ok) {
    return { ok: false, code: "invalid_output", errors: result.errors };
  }

  const budgetEvidence = options.verifyBudgetEvidence || extractor.requiresBudgetEvidence
    ? checkBudgetEvidence(text, result.data.budget, result.data.currency) : undefined;
  if (budgetEvidence && budgetEvidence.status !== "supported") {
    const issue = budgetEvidence.status === "currency_mismatch"
      ? { path: "currency", message: "Currency does not match the code next to the budget in the input text" }
      : { path: "budget", message: "Budget is not supported by an unambiguous numeric budget statement in the input text" };
    return {
      ok: false, code: "invalid_output", rawOutput: output, budgetEvidence,
      errors: [issue]
    };
  }

  const verified = budgetEvidence ? { budgetEvidence, rawOutput: output } : {};
  return options.normalizeIndustry
    ? { ok: true, ...normalizeIndustry(result.data), rawOutput: output, ...verified } : { ...result, ...verified };
}
