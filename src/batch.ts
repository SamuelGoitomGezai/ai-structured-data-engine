import type { z } from "zod";
import type { batchSchema } from "./dataFiles.js";
import { runEngine, type EngineOptions, type EngineResult } from "./engine.js";
import type { Extractor } from "./extractor.js";
import { summarizeReview } from "./review.js";

export async function runBatch(items: z.infer<typeof batchSchema>, extractor: Extractor, options: EngineOptions = {}) {
  const results: { id: string; result: EngineResult }[] = [];
  for (const item of items) {
    results.push({ id: item.id, result: await runEngine(item.text, extractor, options) });
  }
  const succeeded = results.filter(({ result }) => result.ok).length;
  return {
    total: results.length, succeeded, failed: results.length - succeeded,
    review: summarizeReview(results, options.normalizeIndustry === true), results
  };
}
