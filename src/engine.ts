import type { Extractor } from "./extractor.js";
import {
  parseStructuredDataJson,
  type ValidationIssue
} from "./parseStructuredData.js";
import type { StructuredData } from "./schema.js";

export type EngineResult =
  | { ok: true; data: StructuredData }
  | {
      ok: false;
      code: "empty_input" | "extraction_failed" | "invalid_output";
      errors: ValidationIssue[];
    };

/** Text -> provider -> JSON parsing -> runtime validation -> typed data. */
export async function runEngine(
  text: string,
  extractor: Extractor
): Promise<EngineResult> {
  const input = text.trim();
  if (input.length === 0) {
    return {
      ok: false,
      code: "empty_input",
      errors: [{ path: "$", message: "Input text must not be empty" }]
    };
  }

  let output: string;
  try {
    output = await extractor.extract(input);
  } catch {
    // Keep provider errors separate from validation errors and avoid leaking details.
    return {
      ok: false,
      code: "extraction_failed",
      errors: [{ path: "$", message: "The extractor could not process this text" }]
    };
  }

  const result = parseStructuredDataJson(output);
  if (!result.ok) {
    return { ok: false, code: "invalid_output", errors: result.errors };
  }

  return result;
}
