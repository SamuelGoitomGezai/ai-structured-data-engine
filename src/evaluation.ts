import { runEngine, type EngineOptions, type EngineResult } from "./engine.js";
import type { Extractor } from "./extractor.js";
import { structuredDataSchema, type StructuredData } from "./schema.js";
import { summarizeReview, type ReviewSummary } from "./review.js";

export type ExpectedResult =
  | { ok: true; data: StructuredData }
  | { ok: false; code: Extract<EngineResult, { ok: false }>["code"] };

export type EvaluationCase = {
  id: string;
  text: string;
  expected: ExpectedResult;
};

export type EvaluationDifference = {
  path: "ok" | "code" | `data.${keyof StructuredData}`;
  expected: string | number | boolean;
  actual: string | number | boolean;
};

export function compareResult(
  expected: ExpectedResult,
  actual: EngineResult,
  raw = false
): EvaluationDifference[] {
  if (expected.ok && actual.ok) {
    const data = raw ? actual.rawData ?? actual.data : actual.data;
    return structuredDataSchema.keyof().options
      .filter((field) => !Object.is(expected.data[field], data[field]))
      .map((field) => ({ path: `data.${field}` as const, expected: expected.data[field], actual: data[field] }));
  }
  if (!expected.ok && !actual.ok) {
    return expected.code === actual.code ? []
      : [{ path: "code", expected: expected.code, actual: actual.code }];
  }
  return [{ path: "ok", expected: expected.ok, actual: actual.ok }];
}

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
    differences: EvaluationDifference[];
    rawDifferences: EvaluationDifference[];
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
    const differences = compareResult(expected, actual);
    const rawDifferences = compareResult(expected, actual, true);
    const passed = differences.length === 0;
    const rawPassed = rawDifferences.length === 0;

    results.push({ id: example.id, passed, rawPassed, differences, rawDifferences, expected, actual });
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
