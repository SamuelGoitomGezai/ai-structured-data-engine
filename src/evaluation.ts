import { isDeepStrictEqual } from "node:util";
import { runEngine, type EngineOptions, type EngineResult } from "./engine.js";
import type { Extractor } from "./extractor.js";
import type { StructuredData } from "./schema.js";
import { summarizeReview, type ReviewSummary } from "./review.js";

type ExpectedResult =
  | { ok: true; data: StructuredData }
  | { ok: false; code: Extract<EngineResult, { ok: false }>["code"] };

export type EvaluationCase = {
  id: string;
  text: string;
  expected: ExpectedResult;
};

export type EvaluationReport = {
  comparison: "raw" | "normalized-industry";
  total: number;
  passed: number;
  failed: number;
  rawPassed: number;
  rawFailed: number;
  review: ReviewSummary;
  results: {
    id: string;
    passed: boolean;
    rawPassed: boolean;
    expected: ExpectedResult;
    actual: EngineResult;
  }[];
};

/** Compare content as well as schema validity against independent expectations. */
export async function evaluate(
  cases: readonly EvaluationCase[],
  extractor: Extractor,
  options: EngineOptions = {}
): Promise<EvaluationReport> {
  if (cases.length === 0) {
    throw new Error("Evaluation requires at least one case");
  }

  const results: EvaluationReport["results"] = [];
  for (const example of cases) {
    const actual = await runEngine(example.text, extractor, options);
    const expected = example.expected;
    const passed = expected.ok
      ? actual.ok && isDeepStrictEqual(actual.data, expected.data)
      : !actual.ok && actual.code === expected.code;

    const rawPassed = expected.ok
      ? actual.ok && isDeepStrictEqual(actual.rawData ?? actual.data, expected.data)
      : !actual.ok && actual.code === expected.code;

    results.push({ id: example.id, passed, rawPassed, expected, actual });
  }

  const passed = results.filter((result) => result.passed).length;
  const rawPassed = results.filter((result) => result.rawPassed).length;
  return {
    comparison: options.normalizeIndustry ? "normalized-industry" : "raw",
    total: results.length, passed, failed: results.length - passed,
    rawPassed, rawFailed: results.length - rawPassed,
    review: summarizeReview(results.map(({ id, actual }) => ({ id, result: actual })), options.normalizeIndustry === true),
    results
  };
}
