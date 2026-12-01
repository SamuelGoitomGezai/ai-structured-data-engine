import { describe, expect, it } from "vitest";
import {
  parseStructuredData,
  parseStructuredDataJson
} from "../src/parseStructuredData.js";

describe("parseStructuredData", () => {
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
