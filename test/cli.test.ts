import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { demoText } from "../src/mockExtractor.js";
import { runMain, runEvaluation } from "../src/cli.js";
import { fingerprintJson, fingerprintText } from "../src/runMetadata.js";
import { ollamaGenerationSettings, ollamaSystemPrompt } from "../src/ollamaExtractor.js";

function cli(args: string[], input?: string, script = "src/index.ts") {
  const result = spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
    encoding: "utf8", timeout: 10000, ...(input !== undefined ? { input } : {})
  });
  if (result.error) throw result.error;
  return result;
}

describe("CLI integration", () => {
  let directory: string;
  beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "ai-engine-cli-")); });
  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

  it("runs the demo by default", () => {
    const result = cli([]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, data: { budget: 50000 } });
  });
  it("prints a readable summary while saving the complete JSON report", async () => {
    const filename = join(directory, "summary-report.json");
    const result = cli(["--summary", "--output", filename]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Resultat: godkänd struktur.");
    expect(result.stdout).toContain('Budget: 50000 "SEK"');
    expect(result.stdout).toContain("Branschmappning: inte kontrollerad.");
    const saved = JSON.parse(await readFile(filename, "utf8"));
    expect(saved).toMatchObject({ ok: true, data: { budget: 50000 }, run: { operation: "extract" } });
    expect(saved).not.toHaveProperty("summary");
  });
  it("summarizes invalid JSON with its issue and preserves rejection status", async () => {
    const filename = join(directory, "bad-summary.json");
    await writeFile(filename, "{broken");
    const result = cli(["--json-file", filename, "--summary"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Resultat: avvisat svar.");
    expect(result.stdout).toContain("Input is not valid JSON");
  });
  it("shows an explicit zero budget in saved-JSON summary mode", async () => {
    const filename = join(directory, "zero-summary.json");
    await writeFile(filename, '{"industry":"Bookstore","country":"Denmark","budget":0,"currency":"DKK"}');
    const result = cli(["--json-file", filename, "--summary"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Budget: 0 "DKK"');
    expect(result.stdout).not.toContain("Felkod:");
  });
  it("bounds batch details and keeps untrusted IDs on one safe terminal line", async () => {
    const filename = join(directory, "large-summary.json");
    await writeFile(filename, JSON.stringify(Array.from({ length: 12 }, (_, index) => ({
      id: `${index}\n\u001b[31m\u009bBAD`, text: ""
    }))));
    const result = cli(["--batch", filename, "--summary"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("12 poster; 0 godkända av kontrollerna; 12 avvisade");
    expect(result.stdout).toContain("2 fler poster");
    expect(result.stdout).not.toMatch(/[\u001b\u009b]/);
    expect(result.stdout.split("\n").length).toBeLessThan(18);
  });
  it("counts expected budget rejections as matching evaluation cases", async () => {
    const filename = join(directory, "budget-summary.json");
    const result = cli(["--cases", "examples/budget-evidence-cases.json",
      "--responses", "examples/budget-evidence-responses.json", "--verify-budget", "--summary", "--output", filename
    ], undefined, "src/evaluate.ts");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("2/2 fall matchar förväntat resultat; 0 avviker");
    expect(result.stdout).toContain("Ett förväntat avvisat svar räknas som ett matchande fall.");
    expect(JSON.parse(await readFile(filename, "utf8"))).toMatchObject({
      results: [{ actual: { ok: false, code: "invalid_output", budgetEvidence: { status: "missing" } } },
        { actual: { ok: true, data: { budget: 0 } } }]
    });
  });
  it("shows evaluation differences and keeps the failed exit code in summary mode", () => {
    const result = cli(["--cases", "examples/cases.json", "--summary"], undefined, "src/evaluate.ts");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("2/5 fall matchar förväntat resultat; 3 avviker");
    expect(result.stdout).toContain("förväntat true, faktiskt false");
  });
  it.each(["--list", "--schema", "--taxonomy", "--diagnose"])(
    "rejects summary mode for an information command: %s", (mode) => {
      const result = cli([mode, "--summary"]);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stderr).message).toContain("--summary requires");
    }
  );
  it("does not print a success summary when the report cannot be saved", async () => {
    const filename = join(directory, "existing-summary.json");
    await writeFile(filename, "original");
    const result = cli(["--summary", "--output", filename]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr).code).toBe("cli_error");
    expect(await readFile(filename, "utf8")).toBe("original");
  });
  it.each([
    { args: ["--provider", "remote"] },
    { args: ["--provider", "ollama"] },
    { args: ["--model", "fixture:latest"] },
    { args: ["--provider", "ollama", "--model", "fixture:cloud"] },
    { args: ["--provider", "ollama", "--model", "fixture:latest", "--responses", "examples/responses.json"] },
    { args: ["--provider", "ollama", "--model", "fixture:latest", "--schema"] },
    { args: ["--timeout-ms", "0"] },
    { args: ["--timeout-ms", "1.5"] },
    { args: ["--timeout-ms", "60001"] }
  ])("rejects unsuitable provider configuration before making network requests: $args", ({ args }) => {
    const result = cli(args);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).code).toBe("cli_error");
  });
  it("keeps explicit mock mode offline and supports a configurable deadline", () => {
    const result = cli(["--provider", "mock", "--timeout-ms", "1000"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).ok).toBe(true);
    expect(JSON.parse(result.stdout).run).toMatchObject({
      operation: "extract", provider: { kind: "mock", requestedModel: null, responseSetSha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      configuration: { timeoutMs: 1000, normalizeIndustry: false, taxonomyVersion: null, failOnReview: false },
      input: { kind: "text", sha256: fingerprintJson(demoText) }
    });
  });
  it("requires a separate evaluation dataset for the local model", () => {
    const result = cli(["--provider", "ollama", "--model", "fixture:latest"], undefined, "src/evaluate.ts");
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).message).toContain("requires --cases");
  });
  it("accepts piped text", () => {
    const result = cli(["--stdin"], `${demoText}\n`);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).ok).toBe(true);
  });
  it("reads a text file and saves a JSON report", async () => {
    const filename = join(directory, "report.json");
    const result = cli(["--file", "examples/input.txt", "--output", filename]);
    expect(result.status).toBe(0);
    expect(JSON.parse(await readFile(filename, "utf8"))).toMatchObject({ ok: true, data: { currency: "NOK" } });
  });
  it("rejects overwrite without changing the existing file", async () => {
    const filename = join(directory, "input.txt");
    await writeFile(filename, demoText);
    const result = cli(["--file", filename, "--output", filename]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr).code).toBe("cli_error");
    expect(await readFile(filename, "utf8")).toBe(demoText);
  });
  it("validates saved JSON without an extractor", () => {
    const result = cli(["--json-file", "examples/response.json"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true });
    expect(JSON.parse(result.stdout).run).toMatchObject({
      operation: "validate-json", provider: { kind: "validation-only", requestedModel: null, responseSetSha256: null },
      configuration: { timeoutMs: null }, input: { kind: "json-text" }
    });
  });
  it("returns status 1 for invalid JSON data", async () => {
    const filename = join(directory, "bad.json");
    await writeFile(filename, "{broken");
    const result = cli(["--json-file", filename]);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).ok).toBe(false);
  });
  it.each([
    { args: ["--file", "missing.txt"] }, { args: ["--stdin", "text"] },
    { args: ["--unknown"] }, { args: ["--batch"] }
  ])(
    "returns status 2 for invalid command or file: $args", ({ args }) => {
      const result = cli(args);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stderr).code).toBe("cli_error");
    }
  );
  it("lists available examples and displays help", () => {
    expect(JSON.parse(cli(["--list"]).stdout)).toHaveLength(3);
    const result = cli(["--help"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("--batch");
  });
  it("exports the Zod contract as JSON Schema", () => {
    const result = cli(["--schema"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      type: "object", additionalProperties: false,
      required: ["industry", "country", "budget", "currency"],
      properties: { budget: { type: "number", minimum: 0 } }
    });
  });
  it("lists the explicit project taxonomy", () => {
    const result = cli(["--taxonomy"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ version: "learning-v1", categories: expect.any(Array) });
  });
  it("normalizes a saved JSON response only when requested", async () => {
    const filename = join(directory, "raw.json");
    const rawOutput = '{"industry":"clothing","country":"Sweden","budget":50000,"currency":"SEK"}';
    await writeFile(filename, rawOutput);
    const result = cli(["--json-file", filename, "--normalize-industry"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      data: { industry: "Fashion" }, rawData: { industry: "clothing" }, rawOutput
    });
    expect(JSON.parse(cli(["--json-file", filename]).stdout).data.industry).toBe("clothing");
  });
  it("applies normalization to batch results with provenance", () => {
    const result = cli(["--batch", "examples/batch.json", "--normalize-industry"]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.succeeded).toBe(3);
    expect(report.results[0].result).toMatchObject({ rawData: { industry: "Fashion" }, normalization: { status: "canonical" } });
  });
  it("rejects normalization on a command that has no business data", () => {
    const result = cli(["--taxonomy", "--normalize-industry"]);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).code).toBe("cli_error");
  });
  it("returns all batch results even when some requests fail", async () => {
    const filename = join(directory, "batch.json");
    await writeFile(filename, JSON.stringify([
      { id: "unknown", text: "unknown" }, { id: "valid", text: demoText }, { id: "blank", text: "" }
    ]));
    const result = cli(["--batch", filename]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({ total: 3, succeeded: 1, failed: 2 });
    expect(report.results[1]).toMatchObject({ id: "valid", result: { ok: true } });
  });
  it("runs the checked-in batch", () => {
    const result = cli(["--batch", "examples/batch.json"]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ total: 3, succeeded: 3, failed: 0 });
  });
  it("loads custom evaluation cases and saved responses", () => {
    const result = cli(["--cases", "examples/cases.json", "--responses", "examples/responses.json"], undefined, "src/evaluate.ts");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ total: 5, passed: 5, failed: 0 });
  });
  it("keeps raw and normalized replay scores visible in the command report", () => {
    const result = cli([
      "--cases", "examples/local-model-holdout-cases.json",
      "--responses", "examples/industry-normalization-responses.json", "--normalize-industry"
    ], undefined, "src/evaluate.ts");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      comparison: "normalized-industry", total: 5, passed: 5, rawPassed: 3, rawFailed: 2
    });
  });
  it("returns status 1 for a failed evaluation and still saves the report", async () => {
    const filename = join(directory, "report.json");
    const result = cli(["--cases", "examples/cases.json", "--output", filename], undefined, "src/evaluate.ts");
    expect(result.status).toBe(1);
    expect(JSON.parse(await readFile(filename, "utf8"))).toMatchObject({ failed: 3 });
  });
  it("rejects malformed or duplicate dataset entries before processing", async () => {
    const filename = join(directory, "batch.json");
    await writeFile(filename, JSON.stringify([{ id: "a", text: "one" }, { id: "a", text: "two" }]));
    const result = cli(["--batch", filename]);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr)).toMatchObject({ code: "cli_error", errors: expect.any(Array) });
  });

  const reviewArgs = ["--responses", "examples/review-responses.json", "--normalize-industry"];

  it.each([
    { args: ["--batch", "examples/review-batch.json"], script: "src/index.ts", match: "3 poster" },
    { args: ["--cases", "examples/review-cases.json"], script: "src/evaluate.ts", match: "3/3 fall matchar" }
  ])("retains pending review and status 3 in a $script summary", async ({ args, script, match }) => {
    const filename = join(directory, "review-summary.json");
    const result = cli([...args, ...reviewArgs, "--fail-on-review", "--summary", "--output", filename], undefined, script);
    expect(result.status).toBe(3);
    expect(result.stdout).toContain(match);
    expect(result.stdout).toContain("2 utan granskningsbehov; 1 behöver granskas");
    expect(result.stdout).toContain('Granska: "review"');
    if (script === "src/evaluate.ts") {
      expect(result.stdout).toContain("Före branschnormalisering: 2/3 matchar");
    }
    expect(JSON.parse(await readFile(filename, "utf8"))).toMatchObject({
      review: { required: 1, ids: ["review"] }, results: expect.any(Array), run: expect.any(Object)
    });
  });
  it("keeps single-item review visible even without the exit gate", () => {
    const result = cli([...reviewArgs, "--summary", "Unmapped restaurant response."]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Branschmappning: behöver granskas.");
  });

  it("keeps review gating optional while exposing pending IDs", () => {
    const result = cli(["--batch", "examples/review-batch.json", ...reviewArgs]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      total: 3, succeeded: 3, failed: 0,
      review: { checked: true, required: 1, ready: 2, ids: ["review"] }
    });
  });
  it("exits 3 for a review-only batch and saves its complete report", async () => {
    const filename = join(directory, "review-report.json");
    const result = cli(["--batch", "examples/review-batch.json", ...reviewArgs, "--fail-on-review", "--output", filename]);
    expect(result.status).toBe(3);
    const report = JSON.parse(await readFile(filename, "utf8"));
    expect(report.results).toHaveLength(3);
    expect(report.review).toEqual({ checked: true, required: 1, ready: 2, ids: ["review"] });
    expect(report.run).toMatchObject({
      operation: "batch", provider: { kind: "recorded" },
      configuration: { normalizeIndustry: true, taxonomyVersion: "learning-v1", failOnReview: true },
      input: { kind: "batch-requests" }
    });
  });
  it("applies the review gate to a single extracted response", () => {
    const result = cli([...reviewArgs, "--fail-on-review", "Unmapped restaurant response."]);
    expect(result.status).toBe(3);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, normalization: { reviewRequired: true } });
  });
  it("applies the review gate to saved JSON", async () => {
    const filename = join(directory, "restaurant.json");
    await writeFile(filename, '{"industry":"restaurant","country":"Norway","budget":1,"currency":"NOK"}');
    const result = cli(["--json-file", filename, "--normalize-industry", "--fail-on-review"]);
    expect(result.status).toBe(3);
    expect(JSON.parse(result.stdout).data.industry).toBe("restaurant");
  });
  it("allows a mapped alias through the enabled gate", () => {
    const result = cli([...reviewArgs, "--fail-on-review", "Known clothing alias."]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ data: { industry: "Fashion" } });
  });
  it.each([{ script: "src/index.ts" }, { script: "src/evaluate.ts" }])(
    "rejects a gate without normalization in $script", ({ script }) => {
      const result = cli(["--fail-on-review"], undefined, script);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stderr).message).toContain("requires --normalize-industry");
    }
  );
  it("distinguishes a perfect evaluation score from review readiness", () => {
    const result = cli([
      "--cases", "examples/review-cases.json", ...reviewArgs, "--fail-on-review"
    ], undefined, "src/evaluate.ts");
    expect(result.status).toBe(3);
    expect(JSON.parse(result.stdout)).toMatchObject({
      passed: 3, failed: 0, rawPassed: 2,
      review: { checked: true, required: 1, ready: 2, ids: ["review"] }
    });
  });
  it("prioritizes failed data over pending reviews while retaining both in the batch report", async () => {
    const filename = join(directory, "mixed.json");
    await writeFile(filename, JSON.stringify([
      { id: "review", text: "Unmapped restaurant response." }, { id: "blank", text: "" }
    ]));
    const result = cli(["--batch", filename, ...reviewArgs, "--fail-on-review"]);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: 1, review: { required: 1, ids: ["review"] } });
  });
  it("prioritizes mismatched evaluation data over the review gate", async () => {
    const filename = join(directory, "cases.json");
    await writeFile(filename, JSON.stringify([
      {
        id: "review", text: "Unmapped restaurant response.",
        expected: { ok: true, data: { industry: "Cafe", country: "Norway", budget: 120000, currency: "NOK" } }
      }
    ]));
    const result = cli(["--cases", filename, ...reviewArgs, "--fail-on-review"], undefined, "src/evaluate.ts");
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ failed: 1, review: { required: 1 } });
  });

  it("separates input fingerprints from recorded provider fingerprints", async () => {
    const filename = join(directory, "responses.json");
    const first = [{ text: demoText, output: '{"industry":"Fashion","country":"Sweden","budget":1,"currency":"SEK"}' }];
    await writeFile(filename, JSON.stringify(first));
    const run = async () => JSON.parse(JSON.stringify((await runMain(["--responses", filename, demoText])).output)).run;
    const original = await run();
    const changed = [{ ...first[0], output: first[0]!.output.replace('"budget":1', '"budget":2') }];
    await writeFile(filename, JSON.stringify(changed));
    const modified = await run();
    expect(original.input.sha256).toBe(modified.input.sha256);
    expect(original.provider.responseSetSha256).toBe(fingerprintJson(first));
    expect(modified.provider.responseSetSha256).toBe(fingerprintJson(changed));
    expect(original.provider.responseSetSha256).not.toBe(modified.provider.responseSetSha256);
  });

  it("hashes parsed evaluation cases independently of formatting and key order", async () => {
    const filename = join(directory, "cases.json");
    const run = async () => JSON.parse(JSON.stringify((await runEvaluation(["--cases", filename])).output)).run;
    await writeFile(filename, '[{"id":"blank","text":"","expected":{"ok":false,"code":"empty_input"}}]');
    const original = await run();
    await writeFile(filename, '[\n {"expected":{"code":"empty_input","ok":false},"text":"","id":"blank"}\n]');
    const reordered = await run();
    expect(original.input.sha256).toBe(reordered.input.sha256);
    expect(original).toMatchObject({ operation: "evaluate", input: { kind: "evaluation-cases" } });
    await writeFile(filename, '[{"id":"blank","text":"","expected":{"ok":false,"code":"invalid_output"}}]');
    const changed = await run();
    expect(changed.input.sha256).not.toBe(original.input.sha256);
  });

  it("records requested local model settings even when blank input prevents inference", async () => {
    const result = await runMain(["--provider", "ollama", "--model", "fixture:latest", ""]);
    expect(result.exitCode).toBe(1);
    expect(result.output).toMatchObject({
      ok: false, code: "empty_input", run: {
        provider: { kind: "ollama", requestedModel: "fixture:latest", responseSetSha256: null,
          generationSettings: ollamaGenerationSettings, systemPromptSha256: fingerprintText(ollamaSystemPrompt),
          outputSchemaSha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
        configuration: { timeoutMs: 60000, verifyBudgetEvidence: true, budgetEvidenceVersion: "budget-evidence-v2" }
      }
    });
  });

  it("verifies budget evidence offline using the same two learning cases", async () => {
    const args = ["--cases", "examples/budget-evidence-cases.json", "--responses", "examples/budget-evidence-responses.json"];
    const before = cli(args, undefined, "src/evaluate.ts");
    expect(before.status).toBe(1);
    const after = cli([...args, "--verify-budget"], undefined, "src/evaluate.ts");
    expect(after.status).toBe(0);
    expect(JSON.parse(after.stdout)).toMatchObject({ passed: 2, failed: 0,
      run: { configuration: { verifyBudgetEvidence: true, budgetEvidenceVersion: "budget-evidence-v2" } }
    });
  });

  it("retains every batch row and rejects unsupported budgets before industry review", async () => {
    const filename = join(directory, "budget-batch.json");
    const cases = JSON.parse(await readFile("examples/budget-evidence-cases.json", "utf8"));
    await writeFile(filename, JSON.stringify(cases.map(({ id, text }: { id: string; text: string }) => ({ id, text }))));
    const result = cli(["--batch", filename, "--responses", "examples/budget-evidence-responses.json",
      "--verify-budget", "--normalize-industry", "--fail-on-review"]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({ total: 2, succeeded: 1, failed: 1, review: { ready: 1, required: 0 } });
    expect(report.results[0].result).toMatchObject({ ok: false, code: "invalid_output", budgetEvidence: { status: "missing" } });
    expect(report.results[1].result).toMatchObject({ ok: true, data: { budget: 0 }, budgetEvidence: { status: "supported" } });
  });

  it.each(["--json-file", "--schema", "--list", "--taxonomy", "--diagnose"])(
    "rejects a budget evidence check without source text in %s mode", (mode) => {
      const result = cli([mode, ...(mode === "--json-file" ? ["examples/response.json"] : []), "--verify-budget"]);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stderr).message).toContain("requires source text");
    }
  );
});
