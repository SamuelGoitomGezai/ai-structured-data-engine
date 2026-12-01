import { structuredDataSchema, type StructuredData } from "./schema.js";

export type ValidationIssue = {
  path: string;
  message: string;
};

export type ValidationResult =
  | { ok: true; data: StructuredData }
  | { ok: false; errors: ValidationIssue[] };

/** Validate an already parsed JavaScript value at the system boundary. */
export function parseStructuredData(input: unknown): ValidationResult {
  const parsed = structuredDataSchema.safeParse(input);

  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      path: issue.path.length === 0 ? "$" : issue.path.join("."),
      message: issue.message
    }))
  };
}

/** Parse JSON text, then validate the resulting value. */
export function parseStructuredDataJson(json: string): ValidationResult {
  let input: unknown;
  try {
    input = JSON.parse(json) as unknown;
  } catch {
    return {
      ok: false,
      errors: [{ path: "$", message: "Input is not valid JSON" }]
    };
  }
  return parseStructuredData(input);
}
