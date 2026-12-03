import { describe, expect, it } from "vitest";
import { evaluate, type EvaluationCase } from "../src/evaluation.js";
import { evaluationCases } from "../src/evaluationCases.js";
import { demoOutput, MockExtractor } from "../src/mockExtractor.js";

describe("evaluate", () => {
  it("checks all three business examples and both expected failure cases", async () => {
    const report = await evaluate(evaluationCases, new MockExtractor());
    expect(report).toMatchObject({ comparison: "raw", total: 5, passed: 5, failed: 0, rawPassed: 5, rawFailed: 0 });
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
    expect(report.results[0]?.differences).toEqual([]);
    expect(report.results[1]).toMatchObject({ id: "wrong-error", passed: false,
      differences: [{ path: "code", expected: "extraction_failed", actual: "invalid_output" }]
    });
  });

  it("rejects an empty evaluation rather than reporting a misleading success", async () => {
    await expect(evaluate([], new MockExtractor())).rejects.toThrow(
      "Evaluation requires at least one case"
    );
  });

  const expected = { ok: true as const, data: { industry: "Fashion", country: "Sweden", budget: 50000, currency: "SEK" } };

  it("reports raw and normalized accuracy separately for the same provider output", async () => {
    const report = await evaluate([{ id: "alias", text: "a business", expected }], {
      extract: async () => JSON.stringify({ ...expected.data, industry: "Clothing" })
    }, { normalizeIndustry: true });
    expect(report).toMatchObject({ comparison: "normalized-industry", passed: 1, failed: 0, rawPassed: 0, rawFailed: 1 });
    expect(report.results[0]).toMatchObject({
      passed: true, rawPassed: false,
      differences: [],
      rawDifferences: [{ path: "data.industry", expected: "Fashion", actual: "Clothing" }],
      actual: { rawData: { industry: "Clothing" }, data: { industry: "Fashion" } }
    });
  });

  it("still fails normalized answers with the wrong country, budget or currency", async () => {
    const report = await evaluate([{ id: "wrong", text: "a business", expected }], {
      extract: async () => JSON.stringify({ industry: "clothing", country: "Norway", budget: 1, currency: "NOK" })
    }, { normalizeIndustry: true });
    expect(report).toMatchObject({ passed: 0, failed: 1, rawPassed: 0 });
    expect(report.results[0]?.differences).toEqual([
      { path: "data.country", expected: "Sweden", actual: "Norway" },
      { path: "data.budget", expected: 50000, actual: 1 },
      { path: "data.currency", expected: "SEK", actual: "NOK" }
    ]);
    expect(report.results[0]?.rawDifferences).toHaveLength(4);
  });

  it("explains unexpected success and unexpected failure with opposite ok values", async () => {
    const report = await evaluate([
      { id: "unexpected-success", text: "business", expected: { ok: false, code: "invalid_output" } },
      { id: "unexpected-failure", text: "", expected }
    ], { extract: async () => JSON.stringify(expected.data) });
    expect(report.results.map(({ differences }) => differences)).toEqual([
      [{ path: "ok", expected: false, actual: true }],
      [{ path: "ok", expected: true, actual: false }]
    ]);
    expect(report).toMatchObject({ passed: 0, rawPassed: 0, failed: 2 });
  });

  it("does not turn a broad restaurant answer into the expected Cafe label", async () => {
    const report = await evaluate([
      { id: "broad", text: "a cafe", expected: { ok: true, data: { ...expected.data, industry: "Cafe" } } }
    ], { extract: async () => JSON.stringify({ ...expected.data, industry: "restaurant" }) }, { normalizeIndustry: true });
    expect(report).toMatchObject({ passed: 0, failed: 1, rawPassed: 0 });
    expect(report.results[0]?.actual).toMatchObject({
      data: { industry: "restaurant" }, normalization: { status: "unmapped", reviewRequired: true }
    });
    expect(report.review).toEqual({ checked: true, required: 1, ready: 0, ids: ["broad"] });
  });
});
