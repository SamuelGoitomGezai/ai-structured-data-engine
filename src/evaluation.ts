import { isDeepStrictEqual } from "node:util";
import { runEngine, type EngineOptions, type EngineResult } from "./engine.js";
import type { Extractor } from "./extractor.js";
import type { StructuredData } from "./schema.js";

type ExpectedResult =
  | { ok: true; data: StructuredData }
  | { ok: false; code: Extract<EngineResult, { ok: false }>["code"] };

export type EvaluationCase = {
  id: string;
  text: string;
  expected: ExpectedResult;
};

export type EvaluationReport = {
  total: number;
  passed: number;
  failed: number;
  results: {
    id: string;
    passed: boolean;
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

    results.push({ id: example.id, passed, expected, actual });
  }

  const passed = results.filter((result) => result.passed).length;
  return { total: results.length, passed, failed: results.length - passed, results };
}
