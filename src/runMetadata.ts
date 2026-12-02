import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { industryTaxonomy } from "./industryNormalization.js";
import { budgetEvidenceVersion } from "./budgetEvidence.js";

/** Stable JSON for fingerprints: sort object keys, preserve array order and values. */
function canonicalJson(value: unknown, seen = new Set<object>()): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (typeof value !== "object" || value === null || seen.has(value)) {
    throw new Error("Fingerprint input must be finite JSON data without cycles");
  }
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    throw new Error("Fingerprint input must contain only JSON objects and arrays");
  }
  seen.add(value);
  try {
    return Array.isArray(value)
      ? `[${Array.from(value, (item) => canonicalJson(item, seen)).join(",")}]`
      : `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key], seen)}`).join(",")}}`;
  } finally {
    seen.delete(value);
  }
}

export function fingerprintJson(value: unknown): string {
  return fingerprintText(canonicalJson(value));
}

export function fingerprintText(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export type ProviderMetadata = {
  kind: "mock" | "recorded" | "ollama" | "validation-only";
  requestedModel: string | null;
  responseSetSha256: string | null;
  generationSettings?: { temperature: number; num_predict: number };
  systemPromptSha256?: string;
  outputSchemaSha256?: string;
};

export type RunContext = {
  operation: "extract" | "batch" | "validate-json" | "evaluate";
  inputKind: "text" | "batch-requests" | "json-text" | "evaluation-cases";
  input: unknown;
  provider: ProviderMetadata;
  timeoutMs: number | null;
  normalizeIndustry: boolean;
  failOnReview: boolean;
  verifyBudgetEvidence?: boolean;
};

export function startRun(context: RunContext) {
  const startedAt = new Date().toISOString();
  const started = performance.now();
  // Snapshot before execution, so later mutations cannot rewrite provenance.
  const provider: ProviderMetadata = structuredClone(context.provider);
  const configuration = {
    timeoutMs: context.timeoutMs,
    normalizeIndustry: context.normalizeIndustry,
    taxonomyVersion: context.normalizeIndustry ? industryTaxonomy.version : null,
    failOnReview: context.failOnReview,
    verifyBudgetEvidence: context.verifyBudgetEvidence === true,
    budgetEvidenceVersion: context.verifyBudgetEvidence ? budgetEvidenceVersion : null
  };
  const input = {
    kind: context.inputKind,
    fingerprintAlgorithm: "sha256-canonical-json-v1",
    sha256: fingerprintJson(context.input)
  };
  const operation = context.operation;
  return {
    finish() {
      return {
        reportVersion: 1, operation, startedAt, completedAt: new Date().toISOString(),
        durationMs: Math.max(0, Math.round((performance.now() - started) * 1000) / 1000),
        provider, configuration, input
      };
    }
  };
}
