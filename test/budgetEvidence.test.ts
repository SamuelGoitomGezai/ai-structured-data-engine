import { describe, expect, it } from "vitest";
import { checkBudgetEvidence } from "../src/budgetEvidence.js";

describe("numeric budget evidence", () => {
  it.each([
    ["Budget: 0 DKK.", 0],
    ["Jag vill öppna en bokhandel i Danmark. Budgeten är 0 DKK.", 0],
    ["Jag har en budget på 80 000 DKK.", 80000],
    ["Budget på 50\u00a0000 kr.", 50000],
    ["Budget: 12\u202f500,50 EUR.", 12500.5],
    ["Available budget: 12500.5 EUR.", 12500.5],
    ["My starting budget is 50000 SEK.", 50000],
    ["In 2026 I will start a business. Budget: 0 DKK.", 0],
    ["I can invest 80000 DKK.", 80000],
    ["Med 0 EUR i budget startar jag i Tyskland.", 0],
    ["Budget: 100 EUR in budget.", 100],
    ["I have 0.29 EUR in budget.", 0.29],
    ["Budget: 000010,50 EUR.", 10.5],
    ["Country: Norway. Currency: NOK. Industry: Cafe. Budget: 120000.", 120000]
  ] as const)("accepts an explicit supported amount: %s", (text, amount) => {
    const result = checkBudgetEvidence(text, amount);
    expect(result.status).toBe("supported");
    expect(result.evidence.length).toBeGreaterThan(0);
    for (const quote of result.evidence) {
      expect(text.slice(quote.start, quote.end)).toBe(quote.text);
      expect(quote.amount).toBe(amount);
    }
  });

  it.each([
    "Jag vill öppna en bokhandel i Danmark. Valutan är DKK, men budgeten är inte bestämd.",
    "I will start in 2026. My budget is unknown.",
    "We have 0 employees. The budget is undecided.",
    "Bookstore in Denmark, 80000 DKK, no budget statement.",
    "Budget: 1,000 DKK.", "Budget: 1.000 DKK.",
    "Budget: 50 00 DKK.", "Budget: -100 DKK.", "Budget: −100 DKK.",
    "Budget: 1e3 DKK.", "Budget: 0x10 DKK.", "Budget: 10%.",
    "Budget: 1 million DKK.", "Budget: 1k DKK.",
    "Budget: 1 billion DKK.", "Budget: 1 MSEK.", "Budget: 1 hundred DKK.",
    "Budget: 0 DKK, 1000 NOK.",
    "Budget: 0-100 DKK.", "Budget: 0–100 DKK.",
    "Budget: 0 to 100 DKK.", "Budget: 0 or 100 DKK.",
    "I do not have a budget of 0 DKK.",
    "Budget: 0 DKK, not confirmed.",
    "Budget: 9007199254740993 DKK.",
    "Budget: 0 DKK. A second budget is undecided."
  ])("fails closed for missing, ambiguous or unsupported evidence: %s", (text) => {
    expect(["missing", "unsupported", "ambiguous"]).toContain(checkBudgetEvidence(text, 0).status);
  });

  it("rejects a wrong amount rather than matching a numeric substring", () => {
    expect(checkBudgetEvidence("Budget: 80000 DKK.", 0).status).toBe("mismatch");
    expect(checkBudgetEvidence("Budget: 80000 DKK.", 8000).status).toBe("mismatch");
  });

  it("rejects conflicting budgets even when one matches the claimed value", () => {
    expect(checkBudgetEvidence("Budget: 0 DKK. Budget: 80000 DKK.", 0).status).toBe("ambiguous");
  });

  it("allows repeated consistent budget statements", () => {
    expect(checkBudgetEvidence("Budget: 0 DKK. Budgeten är 0 DKK.", 0).status).toBe("supported");
  });

  it.each([
    "I have 100 to 500 EUR in budget.",
    "I have between 100 and 500 EUR in budget.",
    "I have between 100.50 and 500 EUR in budget.",
    "I have 100 EUR and 500 EUR in budget.",
    "I have 500 EUR in budget or 750 EUR.",
    "I have 100 EUR or 500 EUR in budget.",
    "Vi har 100 till 500 EUR i budget.",
    "Vi har mellan 100 och 500 EUR i budget.",
    "Vi har 100 EUR eller 500 EUR i budget.",
    "Vi har upp till 500 EUR i budget.",
    "Budget: 500 EUR, or 750 EUR.",
    "Budget: 500 EUR, eller 750 EUR.",
    "Budget: 500 EUR, 750 EUR."
  ])("does not promote one option or a range endpoint to an exact budget: %s", text => {
    expect(checkBudgetEvidence(text, 500).status).toBe("unsupported");
  });

  it("keeps a separate count and a later explicit budget distinct", () => {
    expect(checkBudgetEvidence("We have 3 founders and 500 EUR in budget.", 500).status).toBe("supported");
    expect(checkBudgetEvidence("I have 500 EUR in budget to start a cafe.", 500).status).toBe("supported");
  });

  it("treats equal amounts in conflicting currencies as ambiguous", () => {
    expect(checkBudgetEvidence("Budget: 500 EUR. Budget: 500 USD.", 500).status).toBe("ambiguous");
  });

  it("preserves the exact source span even when the display code is uppercased", () => {
    const text = "📚 Budget: 2 500,50 eur.";
    const [quote] = checkBudgetEvidence(text, 2500.5, "EUR").evidence;
    expect(quote?.currency).toBe("EUR");
    expect(text.slice(quote?.start, quote?.currencyEnd)).toBe("2 500,50 eur");
  });

  it.each([
    ["1e0 EUR in budget.", 0], ["1e3 EUR in budget.", 3],
    ["0x10 EUR in budget.", 10], ["item0 EUR in budget.", 0],
    ["10_000 EUR in budget.", 0], ["1/0 EUR in budget.", 0],
    ["1*0 EUR in budget.", 0], ["1×0 EUR in budget.", 0],
    ["- 100 EUR in budget.", 100], ["− 100 EUR in budget.", 100],
    ["9007199254740990.99 EUR in budget.", 9007199254740991],
    ["Budget: 9007199254740990.99 EUR.", 9007199254740991]
  ] as const)("rejects partial numeric tokens and lossy decimals: %s", (text, budget) => {
    expect(checkBudgetEvidence(text, budget)).toMatchObject({ status: "unsupported", evidence: [] });
  });
});
