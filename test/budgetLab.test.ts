import { it, expect } from "vitest";
import { checkClaim, measure, trials } from "../src/budgetLab.js";

it("makes a reproducible screening suite with explicit positive and negative controls", () => {
  expect(trials(1)).toEqual(trials(1));
  expect(trials(1)).not.toEqual(trials(2));
  const report = measure(721);
  expect(report.results).toHaveLength(640);
  expect(report.invalid).toBe(448);
  expect(report.results.filter(r => r.accepted !== r.expected)).toEqual([]);
});

it("distinguishes a current amount from a revoked amount and a missing code", () => {
  expect(checkClaim("Budget: 1200 SEK, indragen.", 1200, "SEK").accepted).toBe(false);
  expect(checkClaim("Budget: 1200 kr", 1200, "SEK").accepted).toBe(false);
  expect(checkClaim("Old office closed. Budget: 1200 SEK", 1200, "SEK").accepted).toBe(true);
});
