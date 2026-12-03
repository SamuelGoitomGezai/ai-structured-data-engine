import { describe, expect, it } from "vitest";
import { runBatch } from "../src/batch.js";
import { RecordedExtractor } from "../src/recordedExtractor.js";

describe("batch review", () => {
  const responses = [
    { text: "known", output: '{"industry":"Cafe","country":"Norway","budget":1,"currency":"NOK"}' },
    { text: "review", output: '{"industry":"restaurant","country":"Norway","budget":1,"currency":"NOK"}' }
  ];
  const items = [
    { id: "known", text: "known" }, { id: "review", text: "review" }, { id: "blank", text: "" }
  ];
  it("reports every row and review requirement despite an invalid item", async () => {
    const report = await runBatch(items, new RecordedExtractor(responses), { normalizeIndustry: true });
    expect(report).toMatchObject({
      total: 3, succeeded: 2, failed: 1,
      review: { checked: true, required: 1, ready: 1, ids: ["review"] }
    });
    expect(report.results).toHaveLength(3);
  });
  it("marks raw batches as unassessed", async () => {
    const report = await runBatch(items, new RecordedExtractor(responses));
    expect(report.review).toEqual({ checked: false, required: null, ready: null, ids: [] });
  });
});
