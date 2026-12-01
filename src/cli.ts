import { parseArgs } from "node:util";
import { z, ZodError } from "zod";
import { runBatch } from "./batch.js";
import {
  batchSchema, casesSchema, MAX_FILE_BYTES, readJsonFile, readTextFile,
  responsesSchema, saveReport
} from "./dataFiles.js";
import { runEngine } from "./engine.js";
import { evaluate } from "./evaluation.js";
import { evaluationCases } from "./evaluationCases.js";
import { examples } from "./examples.js";
import { demoText, MockExtractor } from "./mockExtractor.js";
import { parseStructuredDataJson } from "./parseStructuredData.js";
import { RecordedExtractor } from "./recordedExtractor.js";
import { structuredDataSchema } from "./schema.js";

const mainHelp = `AI Structured Data Engine (offline)

npm start -- [text]
npm start -- --file input.txt
npm start -- --stdin
npm start -- --json-file response.json
npm start -- --batch requests.json
npm start -- --list
npm start -- --schema

Options:
  --responses FILE  Replay saved responses instead of built-in examples
  --output FILE     Save JSON to a NEW file (never overwrites)
  --help            Show help

Select one input mode. No input runs the demo. Use -- before text starting with '-'.
Exit codes: 0 success, 1 rejected data/failed cases, 2 command or file error.
No network calls or API keys are used.`;

const evaluationHelp = `Offline evaluation

npm run evaluate -- [--cases cases.json] [--responses responses.json] [--output report.json]

Defaults to five built-in cases. Reports compare expected and actual data.
Output files must not already exist. Exit codes: 0 pass, 1 failed cases, 2 command/file error.`;

type CommandResult = { output: unknown; exitCode: number; outputFile?: string; help?: string };

async function loadExtractor(filename: string | undefined) {
  return filename === undefined
    ? new MockExtractor()
    : new RecordedExtractor(responsesSchema.parse(await readJsonFile(filename)));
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
      list: { type: "boolean" }, schema: { type: "boolean" }, help: { type: "boolean" }
    }
  });
  if (values.help) return { output: null, exitCode: 0, help: mainHelp };
  const modes = [
    values.file !== undefined, values.stdin === true, values["json-file"] !== undefined,
    values.batch !== undefined, values.list === true, values.schema === true, positionals.length > 0
  ].filter(Boolean).length;
  if (modes > 1) throw new Error("Choose only one input mode");
  if (values.responses !== undefined && (values.list || values.schema || values["json-file"] !== undefined)) {
    throw new Error("--responses requires text input or --batch");
  }

  let output: unknown;
  let failed = false;
  if (values.schema) {
    output = z.toJSONSchema(structuredDataSchema);
  } else if (values.list) {
    output = examples.map(({ id, text }) => ({ id, text }));
  } else if (values["json-file"] !== undefined) {
    const result = parseStructuredDataJson(await readTextFile(values["json-file"]));
    output = result;
    failed = !result.ok;
  } else {
    const extractor = await loadExtractor(values.responses);
    if (values.batch !== undefined) {
      const items = batchSchema.parse(await readJsonFile(values.batch));
      const result = await runBatch(items, extractor);
      output = result;
      failed = result.failed > 0;
    } else {
      const text = values.file !== undefined ? await readTextFile(values.file)
        : values.stdin ? await readStdin()
        : positionals.length > 0 ? positionals.join(" ") : demoText;
      const result = await runEngine(text, extractor);
      output = result;
      failed = !result.ok;
    }
  }
  return {
    output, exitCode: failed ? 1 : 0,
    ...(values.output !== undefined ? { outputFile: values.output } : {})
  };
}

export async function runEvaluation(args: string[]): Promise<CommandResult> {
  const { values } = parseArgs({
    args, strict: true,
    options: {
      cases: { type: "string" }, responses: { type: "string" },
      output: { type: "string" }, help: { type: "boolean" }
    }
  });
  if (values.help) return { output: null, exitCode: 0, help: evaluationHelp };
  const cases = values.cases === undefined
    ? evaluationCases : casesSchema.parse(await readJsonFile(values.cases));
  const report = await evaluate(cases, await loadExtractor(values.responses));
  return {
    output: report, exitCode: report.failed > 0 ? 1 : 0,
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
      console.log(JSON.stringify(result.output, null, 2));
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
