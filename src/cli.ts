import { parseArgs } from "node:util";
import { z, ZodError } from "zod";
import { runBatch } from "./batch.js";
import {
  batchSchema, casesSchema, MAX_FILE_BYTES, readJsonFile, readTextFile,
  responsesSchema, saveReport
} from "./dataFiles.js";
import { runEngine, type EngineOptions } from "./engine.js";
import { evaluate } from "./evaluation.js";
import { evaluationCases } from "./evaluationCases.js";
import { examples } from "./examples.js";
import { demoText, MockExtractor } from "./mockExtractor.js";
import { parseStructuredDataJson } from "./parseStructuredData.js";
import { RecordedExtractor } from "./recordedExtractor.js";
import { structuredDataSchema } from "./schema.js";
import { diagnoseOllama, OllamaExtractor, ollamaGenerationSettings, ollamaSystemPrompt } from "./ollamaExtractor.js";
import type { Extractor } from "./extractor.js";
import { industryTaxonomy, normalizeIndustry } from "./industryNormalization.js";
import { needsIndustryReview } from "./review.js";
import { fingerprintJson, fingerprintText, startRun, type ProviderMetadata } from "./runMetadata.js";
import { summarizeBatch, summarizeEvaluation, summarizeSingle } from "./reportSummary.js";

const mainHelp = `AI Structured Data Engine (offline by default)

npm start -- [text]
npm start -- --file input.txt
npm start -- --stdin
npm start -- --json-file response.json
npm start -- --batch requests.json
npm start -- --list
npm start -- --schema
npm start -- --taxonomy
npm start -- --diagnose
npm start -- --provider ollama --model INSTALLED_MODEL "business text"

Options:
  --responses FILE  Replay saved responses instead of built-in examples
  --provider NAME   mock (default) or ollama (fixed loopback endpoint)
  --model NAME      Exact installed local Ollama model name
  --timeout-ms N    Per-request deadline, 1..60000 (default 5000; Ollama 60000)
  --normalize-industry  Apply learning-v1 aliases and preserve raw data in the result
  --verify-budget   Require numeric budget evidence (always enabled for Ollama)
  --fail-on-review  Exit 3 if valid data needs industry review (requires normalization)
  --output FILE     Save JSON to a NEW file (never overwrites)
  --summary         Print a short Swedish summary; --output still saves full JSON
  --help            Show help

Select one input mode. No input runs the demo. Use -- before text starting with '-'.
Exit codes: 0 success, 1 rejected data/failed cases, 2 command/file error, 3 industry review needed.
Mock/recorded modes make no network calls. Ollama mode uses only 127.0.0.1:11434.
No API keys, cloud fallback or automatic model downloads are supported.`;

const evaluationHelp = `Structured data evaluation (offline by default)

npm run evaluate -- [--cases cases.json] [--responses responses.json] [--output report.json]
npm run evaluate -- --provider ollama --model INSTALLED_MODEL --cases examples/local-model-cases.json

Defaults to five built-in cases. Reports compare expected and actual data.
--provider, --model and --timeout-ms work as in the main command.
--normalize-industry compares canonical industry labels and also reports raw accuracy.
--verify-budget checks numeric budget evidence; always enabled for Ollama.
--fail-on-review exits 3 if industry mapping needs review; requires --normalize-industry.
--summary prints a short Swedish summary; --output still saves the full JSON report.
Output files must not already exist. Exit codes: 0 pass, 1 failed cases, 2 command/file error, 3 review needed.`;

type CommandResult = { output: unknown; exitCode: number; outputFile?: string; help?: string; summary?: string };

const providerFlags = {
  provider: { type: "string" }, model: { type: "string" }, "timeout-ms": { type: "string" },
  "normalize-industry": { type: "boolean" }, "fail-on-review": { type: "boolean" },
  "verify-budget": { type: "boolean" }
} as const;

type ProviderArgs = {
  provider?: string | undefined; model?: string | undefined;
  "timeout-ms"?: string | undefined; responses?: string | undefined;
  "normalize-industry"?: boolean | undefined;
  "verify-budget"?: boolean | undefined;
};

async function loadProvider(values: ProviderArgs): Promise<{ extractor: Extractor; options: EngineOptions; metadata: ProviderMetadata }> {
  const provider = values.provider ?? "mock";
  if (provider !== "mock" && provider !== "ollama") throw new Error("--provider must be mock or ollama");
  const timeout = values["timeout-ms"];
  if (timeout !== undefined && (!/^[1-9]\d*$/.test(timeout) || Number(timeout) > 60000)) {
    throw new Error("--timeout-ms must be an integer between 1 and 60000");
  }
  const options = {
    timeoutMs: timeout === undefined ? (provider === "ollama" ? 60000 : 5000) : Number(timeout),
    normalizeIndustry: values["normalize-industry"] === true,
    verifyBudgetEvidence: provider === "ollama" || values["verify-budget"] === true
  };
  if (provider === "ollama") {
    if (values.responses !== undefined) throw new Error("--responses cannot be combined with --provider ollama");
    if (!values.model) throw new Error("--provider ollama requires --model with an exact installed model name");
    return {
      extractor: new OllamaExtractor(values.model), options,
      metadata: {
        kind: "ollama", requestedModel: values.model, responseSetSha256: null,
        generationSettings: ollamaGenerationSettings,
        systemPromptSha256: fingerprintText(ollamaSystemPrompt),
        outputSchemaSha256: fingerprintJson(z.toJSONSchema(structuredDataSchema.nullable()))
      }
    };
  }
  if (values.model !== undefined) throw new Error("--model requires --provider ollama");
  const responses = values.responses === undefined
    ? examples.map(({ text, output }) => ({ text, output }))
    : responsesSchema.parse(await readJsonFile(values.responses));
  return {
    extractor: values.responses === undefined ? new MockExtractor() : new RecordedExtractor(responses),
    options,
    metadata: {
      kind: values.responses === undefined ? "mock" : "recorded",
      requestedModel: null, responseSetSha256: fingerprintJson(responses)
    }
  };
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    length += bytes.length;
    if (length > MAX_FILE_BYTES) throw new Error(`Standard input exceeds ${MAX_FILE_BYTES} bytes`);
    chunks.push(bytes);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function runMain(args: string[]): Promise<CommandResult> {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, strict: true,
    options: {
      file: { type: "string" }, stdin: { type: "boolean" },
      "json-file": { type: "string" }, batch: { type: "string" },
      responses: { type: "string" }, output: { type: "string" },
      list: { type: "boolean" }, schema: { type: "boolean" }, diagnose: { type: "boolean" },
      taxonomy: { type: "boolean" }, summary: { type: "boolean" },
      help: { type: "boolean" }, ...providerFlags
    }
  });
  if (values.help) return { output: null, exitCode: 0, help: mainHelp };
  if (values["fail-on-review"] && !values["normalize-industry"]) {
    throw new Error("--fail-on-review requires --normalize-industry");
  }
  const modes = [
    values.file !== undefined, values.stdin === true, values["json-file"] !== undefined,
    values.batch !== undefined, values.list === true, values.schema === true,
    values.diagnose === true, values.taxonomy === true, positionals.length > 0
  ].filter(Boolean).length;
  if (modes > 1) throw new Error("Choose only one input mode");
  if ([values.responses, values.provider, values.model, values["timeout-ms"]].some((value) => value !== undefined)
      && (values.list || values.schema || values.diagnose || values.taxonomy || values["json-file"] !== undefined)) {
    throw new Error("Provider options require text input or --batch");
  }
  if (values["normalize-industry"] && (values.list || values.schema || values.diagnose || values.taxonomy)) {
    throw new Error("--normalize-industry requires text input, --batch or --json-file");
  }
  if (values["verify-budget"] && (values.list || values.schema || values.diagnose || values.taxonomy || values["json-file"] !== undefined)) {
    throw new Error("--verify-budget requires source text input or --batch");
  }
  if (values.summary && (values.list || values.schema || values.diagnose || values.taxonomy)) {
    throw new Error("--summary requires text input, --batch or --json-file");
  }

  let output: unknown;
  let summary: string | undefined;
  let failed = false;
  let reviewRequired = false;
  if (values.taxonomy) {
    output = industryTaxonomy;
  } else if (values.diagnose) {
    const result = await diagnoseOllama();
    output = result;
    failed = !result.available || result.localModels.length === 0;
  } else if (values.schema) {
    output = z.toJSONSchema(structuredDataSchema);
  } else if (values.list) {
    output = examples.map(({ id, text }) => ({ id, text }));
  } else if (values["json-file"] !== undefined) {
    const rawOutput = await readTextFile(values["json-file"]);
    const run = startRun({
      operation: "validate-json", inputKind: "json-text", input: rawOutput,
      provider: { kind: "validation-only", requestedModel: null, responseSetSha256: null },
      timeoutMs: null, normalizeIndustry: values["normalize-industry"] === true,
      failOnReview: values["fail-on-review"] === true
    });
    const result = parseStructuredDataJson(rawOutput);
    if (result.ok && values["normalize-industry"]) {
      const normalized = { ok: true as const, ...normalizeIndustry(result.data), rawOutput };
      output = { ...normalized, run: run.finish() };
      reviewRequired = needsIndustryReview(normalized);
      if (values.summary) summary = summarizeSingle(normalized, true);
    } else {
      output = { ...result, run: run.finish() };
      if (values.summary) summary = summarizeSingle(result, false);
    }
    failed = !result.ok;
  } else {
    const { extractor, options, metadata } = await loadProvider(values);
    if (values.batch !== undefined) {
      const items = batchSchema.parse(await readJsonFile(values.batch));
      const run = startRun({
        operation: "batch", inputKind: "batch-requests", input: items, provider: metadata,
        timeoutMs: options.timeoutMs ?? 5000, normalizeIndustry: options.normalizeIndustry === true,
        failOnReview: values["fail-on-review"] === true, verifyBudgetEvidence: options.verifyBudgetEvidence === true
      });
      const result = await runBatch(items, extractor, options);
      output = { ...result, run: run.finish() };
      failed = result.failed > 0;
      reviewRequired = (result.review.required ?? 0) > 0;
      if (values.summary) summary = summarizeBatch(result);
    } else {
      const text = values.file !== undefined ? await readTextFile(values.file)
        : values.stdin ? await readStdin()
        : positionals.length > 0 ? positionals.join(" ") : demoText;
      const run = startRun({
        operation: "extract", inputKind: "text", input: text, provider: metadata,
        timeoutMs: options.timeoutMs ?? 5000, normalizeIndustry: options.normalizeIndustry === true,
        failOnReview: values["fail-on-review"] === true, verifyBudgetEvidence: options.verifyBudgetEvidence === true
      });
      const result = await runEngine(text, extractor, options);
      output = { ...result, run: run.finish() };
      failed = !result.ok;
      reviewRequired = options.normalizeIndustry === true && needsIndustryReview(result);
      if (values.summary) summary = summarizeSingle(result, options.normalizeIndustry === true);
    }
  }
  return {
    output, exitCode: failed ? 1 : values["fail-on-review"] && reviewRequired ? 3 : 0,
    ...(summary !== undefined ? { summary } : {}),
    ...(values.output !== undefined ? { outputFile: values.output } : {})
  };
}

export async function runEvaluation(args: string[]): Promise<CommandResult> {
  const { values } = parseArgs({
    args, strict: true,
    options: {
      cases: { type: "string" }, responses: { type: "string" },
      output: { type: "string" }, help: { type: "boolean" }, summary: { type: "boolean" }, ...providerFlags
    }
  });
  if (values.help) return { output: null, exitCode: 0, help: evaluationHelp };
  if (values["fail-on-review"] && !values["normalize-industry"]) {
    throw new Error("--fail-on-review requires --normalize-industry");
  }
  if (values.provider === "ollama" && values.cases === undefined) {
    throw new Error("Ollama evaluation requires --cases; the default cases are specific to the mock provider");
  }
  const cases = values.cases === undefined
    ? evaluationCases : casesSchema.parse(await readJsonFile(values.cases));
  const { extractor, options, metadata } = await loadProvider(values);
  const run = startRun({
    operation: "evaluate", inputKind: "evaluation-cases", input: cases, provider: metadata,
    timeoutMs: options.timeoutMs ?? 5000, normalizeIndustry: options.normalizeIndustry === true,
    failOnReview: values["fail-on-review"] === true, verifyBudgetEvidence: options.verifyBudgetEvidence === true
  });
  const report = await evaluate(cases, extractor, options);
  return {
    output: { ...report, run: run.finish() }, exitCode: report.failed > 0 ? 1
      : values["fail-on-review"] && (report.review.required ?? 0) > 0 ? 3 : 0,
    ...(values.summary ? { summary: summarizeEvaluation(report) } : {}),
    ...(values.output !== undefined ? { outputFile: values.output } : {})
  };
}

export async function execute(command: () => Promise<CommandResult>): Promise<void> {
  try {
    const result = await command();
    if (result.help !== undefined) {
      console.log(result.help);
    } else {
      if (result.outputFile !== undefined) await saveReport(result.outputFile, result.output);
      console.log(result.summary ?? JSON.stringify(result.output, null, 2));
    }
    process.exitCode = result.exitCode;
  } catch (error) {
    const details = error instanceof ZodError
      ? error.issues.map(({ path, message }) => ({ path: path.join(".") || "$", message }))
      : undefined;
    console.error(JSON.stringify({
      ok: false, code: "cli_error",
      message: details ? "Input file does not match the required format"
        : error instanceof Error ? error.message : "Command failed",
      ...(details ? { errors: details } : {})
    }, null, 2));
    process.exitCode = 2;
  }
}
