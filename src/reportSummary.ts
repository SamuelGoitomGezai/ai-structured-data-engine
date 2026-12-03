import type { runBatch } from "./batch.js";
import type { EngineResult } from "./engine.js";
import type { EvaluationReport } from "./evaluation.js";
import type { ValidationResult } from "./parseStructuredData.js";
import type { ReviewSummary } from "./review.js";

const MAX_ROWS = 10;

// Keep untrusted values on one terminal line, with bounded length and no control sequences.
function value(input: string | number | boolean): string {
  return typeof input === "string"
    ? JSON.stringify(input.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").slice(0, 160))
    : String(input);
}

function limited(lines: string[], maximum = MAX_ROWS): string[] {
  return [...lines.slice(0, maximum), ...(lines.length > maximum
    ? [`… ${lines.length - maximum} fler poster; använd --output för hela rapporten.`] : [])];
}

function reviewLines(review: ReviewSummary): string[] {
  return review.checked
    ? [`Branschmappning: ${review.ready} utan granskningsbehov; ${review.required} behöver granskas.`,
      ...limited(review.ids.map((id) => `  Granska: ${value(id)}`))]
    : ["Branschmappning: inte kontrollerad."];
}

const limitation = "Struktur- och regelkontroller garanterar inte att uppgifterna är sanna.";

export function summarizeSingle(result: EngineResult | ValidationResult, reviewChecked: boolean): string {
  const lines = [result.ok ? "Resultat: godkänd struktur." : "Resultat: avvisat svar."];
  if (result.ok) {
    lines.push(`Bransch: ${value(result.data.industry)}`, `Land: ${value(result.data.country)}`,
      `Budget: ${result.data.budget} ${value(result.data.currency)}`);
    lines.push(!reviewChecked ? "Branschmappning: inte kontrollerad."
      : "normalization" in result && result.normalization?.reviewRequired === false
        ? "Branschmappning: inget granskningsbehov."
        : "Branschmappning: behöver granskas.");
  } else {
    if ("code" in result) lines.push(`Felkod: ${result.code}`);
    lines.push(...limited(result.errors.map((error) => `  ${value(error.path)}: ${value(error.message)}`), 5));
  }
  if ("budgetEvidence" in result && result.budgetEvidence) {
    lines.push(`Budgetstöd i källtexten: ${result.budgetEvidence.status}.`);
  }
  return [...lines, limitation].join("\n");
}

export function summarizeBatch(report: Awaited<ReturnType<typeof runBatch>>): string {
  const failures = report.results.flatMap(({ id, result }) => result.ok ? []
    : [`  ${value(id)}: ${result.code}${result.budgetEvidence ? ` (budgetstöd: ${result.budgetEvidence.status})` : ""}`]);
  return [
    `Batch: ${report.total} poster; ${report.succeeded} godkända av kontrollerna; ${report.failed} avvisade.`,
    ...limited(failures), ...reviewLines(report.review), limitation
  ].join("\n");
}

export function summarizeEvaluation(report: EvaluationReport): string {
  const failures = report.results.filter((row) => !row.passed);
  return [
    `Utvärdering: ${report.passed}/${report.total} fall matchar förväntat resultat; ${report.failed} avviker.`,
    `Jämförelse: ${report.comparison === "raw" ? "före branschnormalisering" : "efter branschnormalisering"}.`,
    `Före branschnormalisering: ${report.rawPassed}/${report.total} matchar (efter eventuella budgetkontroller).`,
    ...failures.slice(0, MAX_ROWS).flatMap((row) => [
      `  Avvikelse: ${value(row.id)}`,
      ...limited(row.differences.map((difference) =>
        `    ${difference.path}: förväntat ${value(difference.expected)}, faktiskt ${value(difference.actual)}`), 4)
    ]),
    ...(failures.length > MAX_ROWS ? [`… ${failures.length - MAX_ROWS} fler avvikande fall; använd --output för hela rapporten.`] : []),
    ...reviewLines(report.review),
    "Ett förväntat avvisat svar räknas som ett matchande fall.", limitation
  ].join("\n");
}
