import type { Extractor } from "./extractor.js";

export type RecordedResponse = { text: string; output: string };

/** Replays saved responses exactly; never makes network calls. */
export class RecordedExtractor implements Extractor {
  private readonly responses = new Map<string, string>();

  constructor(responses: readonly RecordedResponse[]) {
    for (const response of responses) {
      const text = response.text.trim();
      if (text.length === 0 || this.responses.has(text)) {
        throw new Error("Recorded response inputs must be nonempty and unique");
      }
      this.responses.set(text, response.output);
    }
  }

  async extract(text: string): Promise<string> {
    const response = this.responses.get(text.trim());
    if (response === undefined) throw new Error("No recorded response for this text");
    return response;
  }
}
