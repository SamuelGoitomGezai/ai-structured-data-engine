import type { EvaluationCase } from "./evaluation.js";

// Keep expected values separate from the mock's answers to catch accidental changes.
export const evaluationCases: readonly EvaluationCase[] = [
  {
    id: "fashion-sweden",
    text: "Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr.",
    expected: {
      ok: true,
      data: { industry: "Fashion", country: "Sweden", budget: 50_000, currency: "SEK" }
    }
  },
  {
    id: "cafe-norway",
    text: "Jag vill öppna ett kafé i Norge med en budget på 120 000 NOK.",
    expected: {
      ok: true,
      data: { industry: "Cafe", country: "Norway", budget: 120_000, currency: "NOK" }
    }
  },
  {
    id: "software-germany-zero-budget",
    text: "Jag vill starta ett mjukvaruföretag i Tyskland med 0 EUR i budget.",
    expected: {
      ok: true,
      data: { industry: "Software", country: "Germany", budget: 0, currency: "EUR" }
    }
  },
  { id: "blank-input", text: " \n ", expected: { ok: false, code: "empty_input" } },
  {
    id: "unknown-input",
    text: "En okänd affärsidé utan ett förberett svar.",
    expected: { ok: false, code: "extraction_failed" }
  }
];
