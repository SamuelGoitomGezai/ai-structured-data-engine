import { z } from "zod";
import { MAX_INPUT_CHARS, MAX_OUTPUT_CHARS, runEngine, type EngineResult } from "./engine.js";
import { budgetEvidenceVersion } from "./budgetEvidence.js";
import { needsIndustryReview } from "./review.js";
import type { StructuredData } from "./schema.js";

export const MAX_RECORDS = 100;
export const MAX_IMPORT_BYTES = 2_000_000;
const record = z.object({
  id: z.string().trim().min(1).max(100),
  text: z.string().max(MAX_INPUT_CHARS),
  output: z.union([z.string(), z.record(z.string(), z.unknown()).transform(value => JSON.stringify(value))])
    .pipe(z.string().max(MAX_OUTPUT_CHARS))
}).strict();

const batch = z.array(record).min(1).max(MAX_RECORDS).refine(
  rows => new Set(rows.map(row => row.id)).size === rows.length,
  "Record names must be unique."
);

export type ReviewInput = z.infer<typeof record>;
export type Decision = "blocked" | "review" | "passed";
export type ReviewRecord = {
  original: ReviewInput;
  initial: EngineResult;
  current: ReviewInput;
  result: EngineResult;
  decision: Decision;
};

export function parseBatch(json: string): ReviewInput[] {
  if (new TextEncoder().encode(json).length > MAX_IMPORT_BYTES) throw new Error("Use a file under 2 MB.");
  let value: unknown;
  try { value = JSON.parse(json); }
  catch { throw new Error("Invalid JSON. Check quotes, commas and brackets."); }
  const parsed = batch.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const [index, field] = issue.path;
    if (typeof index === "number") {
      throw new Error("Record " + (index + 1) + (field ? ", " + String(field) : "") + ": " + issue.message);
    }
    throw new Error(Array.isArray(value) ? issue.message : "Provide a JSON array of records.");
  }
  return parsed.data;
}

function classify(result: EngineResult): Decision {
  if (!result.ok) return "blocked";
  const hasCode = result.budgetEvidence?.evidence.some(item => item.currency);
  if (!hasCode || needsIndustryReview(result)) return "review";
  return "passed";
}

export async function checkRecord(input: ReviewInput, previous?: ReviewRecord): Promise<ReviewRecord> {
  const current = record.parse(input);
  if (previous && current.id !== previous.original.id) throw new Error("Record identity changed.");
  const result = await runEngine(current.text, { extract: async () => current.output }, {
    verifyBudgetEvidence: true, normalizeIndustry: true
  });
  return {
    original: previous?.original ?? current,
    initial: previous?.initial ?? result,
    current, result, decision: classify(result)
  };
}

/** Only offer a one-click edit when the engine found a single unambiguous replacement. */
export function correction(result: EngineResult): Pick<StructuredData, "currency"> | Pick<StructuredData, "budget"> | undefined {
  const proof = result.budgetEvidence;
  if (result.ok || !proof) return;
  if (proof.status === "currency_mismatch") {
    const currency = proof.evidence.find(item => item.currency)?.currency;
    if (currency) return { currency };
  }
  if (proof.status === "mismatch" && proof.evidence[0]) return { budget: proof.evidence[0].amount };
}

export function exportAudit(records: ReviewRecord[]) {
  return {
    version: 1,
    budgetRule: budgetEvidenceVersion,
    scope: "Schema, numeric budget evidence, adjacent currency code and industry mapping. Country and industry require human fact-checking.",
    records,
    passed: records.flatMap(({ result, decision, current }) =>
      decision === "passed" && result.ok ? [{ id: current.id, data: result.data }] : [])
  };
}
