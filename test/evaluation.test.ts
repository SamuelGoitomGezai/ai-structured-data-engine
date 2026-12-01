import { describe, expect, it } from "vitest";
import { evaluate, type EvaluationCase } from "../src/evaluation.js";
import { evaluationCases } from "../src/evaluationCases.js";
import { demoOutput, MockExtractor } from "../src/mockExtractor.js";

describe("evaluate", () => {
  it("checks all three business examples and both expected failure cases", async () => {
    const report = await evaluate(evaluationCases, new MockExtractor());
    expect(report).toMatchObject({ total: 5, passed: 5, failed: 0 });
    expect(report.results).toHaveLength(5);
    expect(report.results.every((result) => result.passed)).toBe(true);
  });

  it("fails schema-valid answers with incorrect content and continues through all cases", async () => {
    const report = await evaluate(evaluationCases, { extract: async () => demoOutput });
    expect(report).toMatchObject({ total: 5, passed: 2, failed: 3 });
    expect(report.results).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "cafe-norway", passed: false }),
      expect.objectContaining({ id: "unknown-input", passed: false })
    ]));
  });

  it("matches the expected error code instead of counting every error as a pass", async () => {
    const cases: EvaluationCase[] = [
      { id: "broken-json", text: "first", expected: { ok: false, code: "invalid_output" } },
      { id: "wrong-error", text: "second", expected: { ok: false, code: "extraction_failed" } }
    ];
    const report = await evaluate(cases, { extract: async () => "{broken" });
    expect(report).toMatchObject({ total: 2, passed: 1, failed: 1 });
    expect(report.results[0]).toMatchObject({ id: "broken-json", passed: true });
    expect(report.results[1]).toMatchObject({ id: "wrong-error", passed: false });
  });

  it("rejects an empty evaluation rather than reporting a misleading success", async () => {
    await expect(evaluate([], new MockExtractor())).rejects.toThrow(
      "Evaluation requires at least one case"
    );
  });
});
