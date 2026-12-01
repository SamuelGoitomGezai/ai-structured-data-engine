import { describe, expect, it } from "vitest";
import {
  parseStructuredData,
  parseStructuredDataJson
} from "../src/parseStructuredData.js";

describe("parseStructuredData", () => {
  const valid = { industry: "Fashion", country: "Sweden", budget: 50_000, currency: "SEK" };

  it.each([null, [], "text", 42, true])("rejects nonobject input: %j", (input) => {
    expect(parseStructuredData(input).ok).toBe(false);
  });

  it.each([NaN, Infinity, -Infinity, -1])("rejects invalid budgets: %s", (budget) => {
    expect(parseStructuredData({ ...valid, budget }).ok).toBe(false);
  });

  it("requires all fields and rejects whitespace-only strings", () => {
    expect(parseStructuredData({ industry: "Fashion" }).ok).toBe(false);
    expect(parseStructuredData({ ...valid, country: " \n " }).ok).toBe(false);
    expect(parseStructuredData({ ...valid, industry: " " }).ok).toBe(false);
  });

  it.each(["null", " NULL ", "unknown", "undefined", "N/A", "not decided", "saknas"])(
    "rejects missing-fact placeholders in required text fields: %j", (placeholder) => {
      expect(parseStructuredData({ ...valid, country: placeholder }).ok).toBe(false);
      expect(parseStructuredData({ ...valid, industry: placeholder }).ok).toBe(false);
    }
  );

  it("accepts decimal and zero budgets and trims text fields", () => {
    expect(parseStructuredData({ ...valid, budget: 0 }).ok).toBe(true);
    expect(parseStructuredData({ ...valid, budget: 10.5, industry: " Fashion ", country: " Sweden " }))
      .toEqual({ ok: true, data: { ...valid, budget: 10.5 } });
  });
  it("accepts a valid structured result", () => {
    const result = parseStructuredData({
      industry: "Fashion",
      country: "Sweden",
      budget: 50_000,
      currency: "SEK"
    });

    expect(result).toEqual({
      ok: true,
      data: {
        industry: "Fashion",
        country: "Sweden",
        budget: 50_000,
        currency: "SEK"
      }
    });
  });

  it("rejects a budget encoded as a string", () => {
    const result = parseStructuredData({
      industry: "Fashion",
      country: "Sweden",
      budget: "50000",
      currency: "SEK"
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: "budget",
            message: expect.stringContaining("number")
          })
        ])
      );
    }
  });

  it("rejects fields outside the contract", () => {
    const result = parseStructuredData({
      industry: "Fashion",
      country: "Sweden",
      budget: 50_000,
      currency: "SEK",
      confidence: 0.9
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: "$",
            message: expect.stringContaining("confidence")
          })
        ])
      );
    }
  });

  it("reports malformed JSON separately from valid JSON with bad fields", () => {
    expect(parseStructuredDataJson("{not-json")).toEqual({
      ok: false,
      errors: [{ path: "$", message: "Input is not valid JSON" }]
    });
  });

  it("rejects invalid currency codes", () => {
    const result = parseStructuredData({
      industry: "Fashion",
      country: "Sweden",
      budget: 50_000,
      currency: "kr"
    });

    expect(result.ok).toBe(false);
  });
});
