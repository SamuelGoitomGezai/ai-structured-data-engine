import { describe, expect, it, vi } from "vitest";
import { runEngine } from "../src/engine.js";
import type { Extractor } from "../src/extractor.js";
import { demoOutput, demoText, MockExtractor } from "../src/mockExtractor.js";

describe("runEngine", () => {
  it("passes text through the mock and returns validated business data", async () => {
    await expect(runEngine(demoText, new MockExtractor())).resolves.toEqual({
      ok: true,
      data: {
        industry: "Fashion",
        country: "Sweden",
        budget: 50_000,
        currency: "SEK"
      }
    });
  });

  it("passes trimmed input to the selected provider exactly once", async () => {
    const extract = vi.fn<Extractor["extract"]>().mockResolvedValue(demoOutput);
    await runEngine(`  ${demoText}\n`, { extract });
    expect(extract).toHaveBeenCalledExactlyOnceWith(demoText);
  });

  it.each(["", "  \n\t "])("rejects blank input before calling a provider: %j", async (text) => {
    const extract = vi.fn<Extractor["extract"]>();
    await expect(runEngine(text, { extract })).resolves.toMatchObject({
      ok: false,
      code: "empty_input"
    });
    expect(extract).not.toHaveBeenCalled();
  });

  it("does not return the demo result for unrelated input", async () => {
    await expect(runEngine("Start a cafe in Norway", new MockExtractor())).resolves.toMatchObject({
      ok: false,
      code: "extraction_failed"
    });
  });

  it("handles provider failure without exposing the internal error", async () => {
    const extractor: Extractor = {
      async extract() {
        throw new Error("Private provider detail");
      }
    };
    await expect(runEngine(demoText, extractor)).resolves.toEqual({
      ok: false,
      code: "extraction_failed",
      errors: [{ path: "$", message: "The extractor could not process this text" }]
    });
  });

  it("rejects malformed JSON returned by a provider", async () => {
    const extractor: Extractor = { extract: async () => "{broken" };
    await expect(runEngine(demoText, extractor)).resolves.toEqual({
      ok: false,
      code: "invalid_output",
      errors: [{ path: "$", message: "Input is not valid JSON" }]
    });
  });

  it.each(["50000", -100])("rejects a provider budget outside the contract: %j", async (budget) => {
    const extractor: Extractor = {
      extract: async () => JSON.stringify({
        industry: "Fashion", country: "Sweden", budget, currency: "SEK"
      })
    };
    const result = await runEngine(demoText, extractor);
    expect(result).toMatchObject({
      ok: false,
      code: "invalid_output",
      errors: expect.arrayContaining([expect.objectContaining({ path: "budget" })])
    });
  });

  it("rejects valid JSON that does not contain a business object", async () => {
    await expect(runEngine(demoText, { extract: async () => "null" })).resolves.toMatchObject({
      ok: false,
      code: "invalid_output"
    });
  });
});
