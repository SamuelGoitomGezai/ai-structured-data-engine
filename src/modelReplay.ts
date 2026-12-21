import cases from "../examples/review-challenge.json" with { type: "json" };
import responses from "../examples/review-challenge-responses.json" with { type: "json" };
import { evaluate, type EvaluationCase } from "./evaluation.js";
import { RecordedExtractor } from "./recordedExtractor.js";

// Both paths must see exactly the same outputs. Only the validation rules change.
export async function replayModelTest() {
  const extractor = new RecordedExtractor(responses);
  const examples = cases as EvaluationCase[];
  const schema = await evaluate(examples, extractor);
  const checked = await evaluate(examples, extractor, { verifyBudgetEvidence: true, normalizeIndustry: true });

  const results = checked.results.map((row, index) => ({
    id: row.id,
    text: examples[index]!.text,
    output: row.actual.rawOutput,
    expected: row.expected,
    schemaMatched: schema.results[index]!.passed,
    evidenceMatched: row.rawPassed,
    normalizedMatched: row.passed,
    result: row.actual
  }));
  return { total: checked.total, schema: schema.passed, evidence: checked.rawPassed, mapped: checked.passed, results };
}
