import { describe, expect, it } from "vitest";
import { checkRecord, correction, exportAudit, parseBatch } from "../src/extractionReview.js";

const output = { industry: "Cafe", country: "France", budget: 500, currency: "USD" };
const input = { id: "Paris", text: "Budget: 500 EUR.", output: JSON.stringify(output) };

describe("browser extraction review", () => {
  it("keeps the original result and rechecks the correction before export", async () => {
    const first = await checkRecord(input);
    expect(first.decision).toBe("blocked");
    const change = correction(first.result);
    expect(change).toEqual({ currency: "EUR" });
    const next = await checkRecord({ ...input, output: JSON.stringify({ ...output, ...change }) }, first);
    expect(next.original).toEqual(input);
    expect(next.initial).toMatchObject({ ok: false, budgetEvidence: { status: "currency_mismatch" } });
    expect(next.decision).toBe("passed");
    expect(exportAudit([next]).passed).toEqual([{ id: "Paris", data: { ...output, currency: "EUR" } }]);
  });

  it("checks for other problems after correcting an amount", async () => {
    const first = await checkRecord({ ...input, text: "Budget: 900 EUR." });
    const change = correction(first.result);
    expect(change).toEqual({ budget: 900 });
    const second = await checkRecord({ ...first.current, output: JSON.stringify({ ...output, ...change }) }, first);
    expect(second.result).toMatchObject({ ok: false, budgetEvidence: { status: "currency_mismatch" } });
    expect(exportAudit([second]).passed).toEqual([]);
  });

  it.each(["Budget: 500.", "Budget: 500 kr."])("requires manual review without an explicit currency code: %s", async text => {
    const row = await checkRecord({ ...input, text });
    expect(row.decision).toBe("review");
    expect(exportAudit([row]).passed).toEqual([]);
  });

  it("keeps malformed, unsupported and unmapped outputs out of passing rows", async () => {
    const inputs = parseBatch(JSON.stringify([
      { ...input, id: "broken", output: "{" },
      { ...input, id: "range", text: "100 to 500 USD in budget.", output },
      { ...input, id: "unknown", text: "Budget: 500 USD.", output: { ...output, industry: "Ceramics" } }
    ]));
    const records = await Promise.all(inputs.map(item => checkRecord(item)));
    expect(records.map(row => row.decision)).toEqual(["blocked", "blocked", "review"]);
    expect(records.map(row => correction(row.result))).toEqual([undefined, undefined, undefined]);
    expect(exportAudit(records).passed).toEqual([]);
  });

  it("preserves the original over successive edits and prevents changing identity", async () => {
    const first = await checkRecord(input);
    const second = await checkRecord({ ...input, text: "Budget: 500 USD." }, first);
    const third = await checkRecord({ ...input, text: "Budget: 12 USD." }, second);
    expect(third.original).toEqual(input);
    expect(third.initial).toEqual(first.result);
    await expect(checkRecord({ ...input, id: "Berlin" }, first)).rejects.toThrow("identity");
  });

  it("rejects a whole batch on duplicate names, excess size or malformed records", () => {
    expect(() => parseBatch(JSON.stringify([input, { ...input, id: " Paris " }]))).toThrow("unique");
    expect(() => parseBatch(JSON.stringify([input, { ...input, text: 10 }]))).toThrow("Record 2");
    expect(() => parseBatch("[" + "å".repeat(1_000_000) + "]")).toThrow("2 MB");
    expect(() => parseBatch("[]")).toThrow();
    expect(() => parseBatch(JSON.stringify(Array.from({ length: 101 }, (_, i) => ({ ...input, id: String(i) }))))).toThrow();
  });
});
