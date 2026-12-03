import { examples } from "./examples.js";
import { RecordedExtractor } from "./recordedExtractor.js";

export const demoText = examples[0].text;
export const demoOutput = examples[0].output;

/** Fixed test data, not a model: unknown text must never get a made-up answer. */
export class MockExtractor extends RecordedExtractor {
  constructor() {
    super(examples);
  }
}
