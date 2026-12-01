import type { Extractor } from "./extractor.js";
import { examples } from "./examples.js";

export const demoText = examples[0].text;
export const demoOutput = examples[0].output;

/** Fixed test data, not a model: unknown text must never get a made-up answer. */
export class MockExtractor implements Extractor {
  private readonly responses = new Map(
    examples.map(({ text, output }) => [text, output] as [string, string])
  );

  async extract(text: string): Promise<string> {
    const response = this.responses.get(text.trim());
    if (response === undefined) {
      throw new Error("No mock response exists for this text");
    }

    return response;
  }
}
