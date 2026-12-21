import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_INPUT_CHARS, MAX_OUTPUT_CHARS, runEngine } from "../src/engine.js";
import type { Extractor } from "../src/extractor.js";
import { demoOutput, demoText, MockExtractor } from "../src/mockExtractor.js";

describe("runEngine", () => {
  afterEach(() => vi.useRealTimers());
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
    expect(extract).toHaveBeenCalledExactlyOnceWith(demoText, {
      signal: expect.any(AbortSignal)
    });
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

  it("rejects oversized raw input before trimming or calling the provider", async () => {
    const extract = vi.fn<Extractor["extract"]>();
    const result = await runEngine(" ".repeat(MAX_INPUT_CHARS + 1), { extract });
    expect(result).toMatchObject({ ok: false, code: "input_too_large" });
    expect(extract).not.toHaveBeenCalled();
  });

  it("accepts input at the limit", async () => {
    const result = await runEngine("x".repeat(MAX_INPUT_CHARS), {
      extract: async () => demoOutput
    });
    expect(result.ok).toBe(true);
  });

  it("keeps normalization opt-in and preserves the exact provider response", async () => {
    const output = ' {"industry":"clothing","country":"Sweden","budget":50000,"currency":"SEK"}\n';
    const extractor = { extract: async () => output };
    const raw = await runEngine(demoText, extractor);
    expect(raw).toMatchObject({ ok: true, data: { industry: "clothing" } });
    expect(raw).not.toHaveProperty("normalization");
    const normalized = await runEngine(demoText, extractor, { normalizeIndustry: true });
    expect(normalized).toMatchObject({
      ok: true, data: { industry: "Fashion" }, rawData: { industry: "clothing" }, rawOutput: output,
      normalization: { taxonomyVersion: "learning-v1", status: "normalized" }
    });
  });

  it("never uses normalization to rescue invalid data", async () => {
    const result = await runEngine(demoText, {
      extract: async () => JSON.stringify({ industry: "clothing", country: "null", budget: 0, currency: "SEK" })
    }, { normalizeIndustry: true });
    expect(result).toMatchObject({ ok: false, code: "invalid_output" });
    expect(result).not.toHaveProperty("normalization");
  });

  it("rejects an invented zero after schema validation and preserves the provider response", async () => {
    const rawOutput = ' {"industry":"Bookstore","country":"Denmark","budget":0,"currency":"DKK"}\n';
    const text = "Jag vill öppna en bokhandel i Danmark. Valutan är DKK, men budgeten är inte bestämd.";
    const result = await runEngine(text, { extract: async () => rawOutput }, {
      verifyBudgetEvidence: true, normalizeIndustry: true
    });
    expect(result).toMatchObject({
      ok: false, code: "invalid_output", rawOutput,
      errors: [{ path: "budget", message: expect.stringContaining("not supported") }],
      budgetEvidence: { status: "missing", claimedBudget: 0, evidence: [] }
    });
    expect(result).not.toHaveProperty("data");
    expect(result).not.toHaveProperty("normalization");
  });

  it("accepts and quotes an explicitly stated zero without changing the amount", async () => {
    const output = JSON.stringify({ industry: "Bookstore", country: "Denmark", budget: 0, currency: "DKK" });
    const text = "  📚 Bokhandel i Danmark. Budgeten är 0 DKK.\n";
    const result = await runEngine(text, { extract: async () => output }, { verifyBudgetEvidence: true });
    expect(result).toMatchObject({ ok: true, data: { budget: 0 }, rawOutput: output,
      budgetEvidence: { status: "supported", evidence: [{ text: "0", amount: 0 }] }
    });
    if (result.ok) expect(result.budgetEvidence?.evidence[0]?.start).toBe(text.indexOf("0"));
  });

  it("honors a provider requirement even when the caller sets the optional flag false", async () => {
    const result = await runEngine("No amount given", {
      requiresBudgetEvidence: true, extract: async () => demoOutput
    }, { verifyBudgetEvidence: false });
    expect(result).toMatchObject({ ok: false, code: "invalid_output", budgetEvidence: { status: "missing" } });
  });

  it.each(["Budget: 500 EUR.", "Vi har 500 eur i budget.", "Budget: 500EUR."])(
    "rejects a wrong currency even when the amount matches: %s", async text => {
      const output = JSON.stringify({ industry: "Cafe", country: "France", budget: 500, currency: "USD" });
      const result = await runEngine(text, {
        requiresBudgetEvidence: true, extract: async () => output
      });
      expect(result).toMatchObject({
        ok: false, code: "invalid_output", rawOutput: output, errors: [{ path: "currency" }],
        budgetEvidence: { status: "currency_mismatch", evidence: [{ amount: 500, currency: "EUR" }] }
      });
      expect(result).not.toHaveProperty("data");
    }
  );

  it.each(["Budget: 500 eur.", "Budget: 500.", "Vi har 500 EUR i budget."])(
    "accepts a matching or omitted currency suffix: %s", async text => {
      const output = JSON.stringify({ industry: "Cafe", country: "France", budget: 500, currency: "EUR" });
      const result = await runEngine(text, { extract: async () => output }, { verifyBudgetEvidence: true });
      expect(result).toMatchObject({ ok: true, data: { currency: "EUR" } });
    }
  );

  it("rejects oversized output before JSON parsing", async () => {
    const result = await runEngine(demoText, {
      extract: async () => "x".repeat(MAX_OUTPUT_CHARS + 1)
    });
    expect(result).toMatchObject({ ok: false, code: "output_too_large" });
  });

  it("times out an uncooperative provider and aborts its signal", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const promise = runEngine(demoText, {
      extract: (_text, options) => {
        signal = options?.signal;
        return new Promise(() => {});
      }
    }, { timeoutMs: 20 });
    await vi.advanceTimersByTimeAsync(20);
    await expect(promise).resolves.toMatchObject({ ok: false, code: "extraction_timeout" });
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps abort-triggered rejection classified as timeout", async () => {
    vi.useFakeTimers();
    const promise = runEngine(demoText, {
      extract: (_text, options) => new Promise((_resolve, reject) => {
        options?.signal.addEventListener("abort", () => reject(new Error("aborted")));
      })
    }, { timeoutMs: 20 });
    await vi.advanceTimersByTimeAsync(20);
    await expect(promise).resolves.toMatchObject({ ok: false, code: "extraction_timeout" });
  });

  it("clears the timeout when the provider completes", async () => {
    vi.useFakeTimers();
    await runEngine(demoText, new MockExtractor());
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([0, -1, 0.5, 60001, NaN])("rejects an invalid timeout setting: %s", async (timeoutMs) => {
    await expect(runEngine(demoText, new MockExtractor(), { timeoutMs })).rejects.toThrow(RangeError);
  });
});
