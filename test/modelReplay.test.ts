import { describe, expect, it } from "vitest";
import { replayModelTest } from "../src/modelReplay.js";
import { casesSchema, responsesSchema } from "../src/dataFiles.js";
import cases from "../examples/review-challenge.json" with { type: "json" };
import responses from "../examples/review-challenge-responses.json" with { type: "json" };

describe("model replay", () => {
  it("attaches each captured response to its exact source", async () => {
    const inputs = casesSchema.parse(cases);
    const outputs = responsesSchema.parse(responses);
    const report = await replayModelTest();
    expect(outputs).toHaveLength(inputs.length);
    for (const row of report.results) {
      expect(row.output).toBeDefined();
      expect(row.output).toBe(outputs.find(item => item.text === row.text)?.output);
    }
  });

  it("distinguishes four unsupported claims from the one label difference", async () => {
    const report = await replayModelTest();
    expect(report).toMatchObject({ total: 8, schema: 3, evidence: 7, mapped: 8 });
    const blocked = report.results.filter(row => !row.expected.ok);
    expect(blocked.map(row => row.result.budgetEvidence?.status)).toEqual([
      "unsupported", "ambiguous", "missing", "unsupported"
    ]);
    for (const row of blocked) {
      expect(row).toMatchObject({ schemaMatched: false, evidenceMatched: true, result: { ok: false, code: "invalid_output" } });
    }
    expect(report.results.filter(row => !row.evidenceMatched && row.normalizedMatched).map(row => row.id))
      .toEqual(["swedish-bakery"]);
  });
});
