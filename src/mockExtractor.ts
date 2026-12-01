import type { Extractor } from "./extractor.js";

export const demoText =
  "Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr.";

export const demoOutput = JSON.stringify({
  industry: "Fashion",
  country: "Sweden",
  budget: 50_000,
  currency: "SEK"
});

/** Fixed test data, not a model: unknown text must never get a made-up answer. */
export class MockExtractor implements Extractor {
  async extract(text: string): Promise<string> {
    if (text.trim() !== demoText) {
      throw new Error("No mock response exists for this text");
    }

    return demoOutput;
  }
}
