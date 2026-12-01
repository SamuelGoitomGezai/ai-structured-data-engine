import { describe, expect, it } from "vitest";
import { summarizeReview, needsIndustryReview } from "../src/review.js";
import { normalizeIndustry } from "../src/industryNormalization.js";
import type { EngineResult } from "../src/engine.js";

const business = { industry: "Cafe", country: "Norway", budget: 120000, currency: "NOK" };
const normalized = (industry: string): EngineResult => ({ ok: true, ...normalizeIndustry({ ...business, industry }) });

describe("industry review summary", () => {
  it("does not present unchecked data as ready or free of review", () => {
    expect(summarizeReview([{ id: "raw", result: { ok: true, data: business } }], false))
      .toEqual({ checked: false, required: null, ready: null, ids: [] });
  });
  it("counts known, alias and unmapped rows separately from failed data", () => {
    const items: { id: string; result: EngineResult }[] = [
      { id: "known", result: normalized("Cafe") },
      { id: "alias", result: normalized("café") },
      { id: "review", result: normalized("restaurant") },
      { id: "invalid", result: { ok: false, code: "invalid_output", errors: [] } }
    ];
    expect(summarizeReview(items, true)).toEqual({ checked: true, required: 1, ready: 2, ids: ["review"] });
  });
  it("requires review if successful data unexpectedly lacks mapping metadata", () => {
    const result: EngineResult = { ok: true, data: business };
    expect(needsIndustryReview(result)).toBe(true);
    expect(summarizeReview([{ id: "unassessed", result }], true))
      .toEqual({ checked: true, required: 1, ready: 0, ids: ["unassessed"] });
  });
  it("does not count expected validation failures as reviewable data", () => {
    const result: EngineResult = { ok: false, code: "empty_input", errors: [] };
    expect(needsIndustryReview(result)).toBe(false);
    expect(summarizeReview([{ id: "blank", result }], true))
      .toEqual({ checked: true, required: 0, ready: 0, ids: [] });
  });
});
