import { z } from "zod";
import { runEngine, MAX_INPUT_CHARS } from "./engine.js";
import { examples } from "./examples.js";
import type { Extractor } from "./extractor.js";
import { RecordedExtractor } from "./recordedExtractor.js";
import { OllamaExtractor, ollamaGenerationSettings, ollamaSystemPrompt } from "./ollamaExtractor.js";
import { fingerprintJson, fingerprintText, startRun } from "./runMetadata.js";
import { structuredDataSchema } from "./schema.js";

export const workbenchModel = "qwen2.5:1.5b";
const bookstoreOutput = JSON.stringify({ industry: "Bookstore", country: "Denmark", budget: 0, currency: "DKK" });
const demoTitles: Record<typeof examples[number]["id"], string> = {
  "fashion-sweden": "Mode i Sverige", "cafe-norway": "Kafé i Norge", "software-germany": "Mjukvara · nollbudget"
};
export const workbenchExamples = [
  ...examples.map(example => ({ ...example, title: demoTitles[example.id] })),
  { id: "budget-missing", title: "Bokhandel · budget saknas", text: "Jag vill öppna en bokhandel i Danmark. Valutan är DKK, men budgeten är inte bestämd.", output: bookstoreOutput },
  { id: "budget-zero", title: "Bokhandel · nollbudget", text: "Jag vill öppna en bokhandel i Danmark. Budgeten är 0 DKK.", output: bookstoreOutput }
];

export const workbenchInputSchema = z.object({
  text: z.string().max(MAX_INPUT_CHARS),
  mode: z.enum(["demo", "local"]),
  normalizeIndustry: z.boolean()
}).strict();
export type WorkbenchInput = z.infer<typeof workbenchInputSchema>;
export type WorkbenchReport = Awaited<ReturnType<typeof analyzeWorkbench>>;

/** Use the same engine and provenance contract as the command line. */
export async function analyzeWorkbench(input: WorkbenchInput, localExtractor?: Extractor) {
  const local = input.mode === "local";
  const responses = workbenchExamples.map(({ text, output }) => ({ text, output }));
  const run = startRun({
    operation: "extract", inputKind: "text", input: input.text,
    provider: local ? {
      kind: "ollama", requestedModel: workbenchModel, responseSetSha256: null,
      generationSettings: ollamaGenerationSettings,
      systemPromptSha256: fingerprintText(ollamaSystemPrompt),
      outputSchemaSha256: fingerprintJson(z.toJSONSchema(structuredDataSchema.nullable()))
    } : { kind: "recorded", requestedModel: null, responseSetSha256: fingerprintJson(responses) },
    timeoutMs: local ? 60000 : 5000, normalizeIndustry: input.normalizeIndustry,
    failOnReview: input.normalizeIndustry, verifyBudgetEvidence: true
  });
  const result = await runEngine(input.text, local ? localExtractor ?? new OllamaExtractor(workbenchModel) : new RecordedExtractor(responses), {
    timeoutMs: local ? 60000 : 5000, normalizeIndustry: input.normalizeIndustry, verifyBudgetEvidence: true
  });
  return { ...result, run: run.finish() };
}
