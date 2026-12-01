import { describe, expect, it } from "vitest";
import { normalizeIndustry } from "../src/industryNormalization.js";

const business = { industry: "Bakery", country: "France", budget: 12500.5, currency: "EUR" };

describe("industry normalization", () => {
  it.each([
    ["bakery", "Bakery"], ["BAKERY", "Bakery"], ["bageri", "Bakery"],
    ["Clothing", "Fashion"], ["apparel", "Fashion"], ["klädföretag", "Fashion"],
    ["café", "Cafe"], ["coffee shop", "Cafe"], ["bokhandel", "Bookstore"],
    ["mjukvara", "Software"], ["consultancy", "Consulting"]
  ])("maps an explicit alias %s to %s", (industry, canonical) => {
    const result = normalizeIndustry({ ...business, industry });
    expect(result.data).toEqual({ ...business, industry: canonical });
    expect(result.rawData.industry).toBe(industry);
    expect(result.normalization).toEqual({
      taxonomyVersion: "learning-v1", status: "normalized", rawIndustry: industry,
      canonicalIndustry: canonical, reviewRequired: false
    });
  });

  it("identifies a canonical label without claiming a correction", () => {
    const result = normalizeIndustry(business);
    expect(result.data).toEqual(business);
    expect(result.normalization.status).toBe("canonical");
  });

  it.each(["restaurant", "Retail", "Cafeteria", "software-hardware", "bakery!!!"])(
    "preserves an unmapped label and flags it for review: %s", (industry) => {
      const result = normalizeIndustry({ ...business, industry });
      expect(result.data.industry).toBe(industry);
      expect(result.normalization).toMatchObject({
        status: "unmapped", canonicalIndustry: null, reviewRequired: true
      });
    }
  );

  it("supports Unicode and repeated whitespace without changing the saved raw value", () => {
    const industry = "  ＣＯＦＦＥＥ   ＳＨＯＰ  ";
    const result = normalizeIndustry({ ...business, industry });
    expect(result.data.industry).toBe("Cafe");
    expect(result.rawData.industry).toBe(industry);
  });

  it("does not mutate the input or unrelated fields", () => {
    const input = Object.freeze({ ...business, industry: "bakery" });
    const result = normalizeIndustry(input);
    expect(input.industry).toBe("bakery");
    result.data.budget = 1;
    expect(result.rawData.budget).toBe(12500.5);
    expect(input.budget).toBe(12500.5);
  });
});
