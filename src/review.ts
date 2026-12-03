import type { EngineResult } from "./engine.js";

export type ReviewSummary =
  | { checked: false; required: null; ready: null; ids: string[] }
  | { checked: true; required: number; ready: number; ids: string[] };

/** Review readiness is about industry mapping, not factual accuracy. */
export function needsIndustryReview(result: EngineResult): boolean {
  // Fail closed if normalized metadata is unexpectedly missing on a successful result.
  return result.ok && result.normalization?.reviewRequired !== false;
}

export function summarizeReview(
  items: readonly { id: string; result: EngineResult }[],
  checked: boolean
): ReviewSummary {
  if (!checked) return { checked: false, required: null, ready: null, ids: [] };
  const successful = items.filter(({ result }) => result.ok);
  const ids = successful.filter(({ result }) => needsIndustryReview(result)).map(({ id }) => id);
  return { checked: true, required: ids.length, ready: successful.length - ids.length, ids };
}
