import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  batchSchema, casesSchema, MAX_FILE_BYTES, readJsonFile, readTextFile,
  responsesSchema, saveReport
} from "../src/dataFiles.js";
import { RecordedExtractor } from "../src/recordedExtractor.js";

describe("file boundaries", () => {
  let directory: string;
  beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "ai-engine-files-")); });
  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

  it("reads UTF-8 data and parses JSON without changing values", async () => {
    const filename = join(directory, "input.json");
    await writeFile(filename, '{"text":"kläder"}');
    await expect(readJsonFile(filename)).resolves.toEqual({ text: "kläder" });
  });
  it("reports malformed JSON", async () => {
    const filename = join(directory, "input.json");
    await writeFile(filename, "{broken");
    await expect(readJsonFile(filename)).rejects.toThrow("valid JSON");
  });
  it("rejects files larger than the byte limit", async () => {
    const filename = join(directory, "large.txt");
    await writeFile(filename, "x".repeat(MAX_FILE_BYTES + 1));
    await expect(readTextFile(filename)).rejects.toThrow("exceeds");
  });
  it("rejects directories", async () => {
    await expect(readTextFile(directory)).rejects.toThrow("regular file");
  });
  it.skipIf(process.platform === "win32")("rejects a FIFO without waiting for a writer", () => {
    const filename = join(directory, "input.pipe");
    expect(spawnSync("mkfifo", [filename]).status).toBe(0);
    const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e",
      'import { readTextFile } from "./src/dataFiles.ts"; try { await readTextFile(process.argv[1]); process.exitCode = 1; } catch (error) { if (!error.message.includes("regular file")) throw error; }',
      filename], { encoding: "utf8", timeout: 3000 });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
  });
  it("never overwrites an existing file", async () => {
    const filename = join(directory, "report.json");
    await saveReport(filename, { result: "original" });
    await expect(saveReport(filename, { result: "replacement" })).rejects.toMatchObject({ code: "EEXIST" });
    expect(JSON.parse(await readFile(filename, "utf8"))).toEqual({ result: "original" });
  });
});

describe("dataset contracts", () => {
  it("rejects duplicate IDs after trimming", () => {
    expect(batchSchema.safeParse([{ id: "same", text: "a" }, { id: " same ", text: "b" }]).success).toBe(false);
  });
  it("rejects empty or oversized batches and extra fields", () => {
    expect(batchSchema.safeParse([]).success).toBe(false);
    expect(batchSchema.safeParse(Array.from({ length: 1001 }, (_, n) => ({ id: String(n), text: "a" }))).success).toBe(false);
    expect(batchSchema.safeParse([{ id: "a", text: "a", hidden: true }]).success).toBe(false);
  });
  it("rejects invalid expected data and unknown failure codes", () => {
    expect(casesSchema.safeParse([{ id: "a", text: "a", expected: { ok: true, data: {} } }]).success).toBe(false);
    expect(casesSchema.safeParse([{ id: "a", text: "a", expected: { ok: false, code: "anything" } }]).success).toBe(false);
  });
  it("rejects ambiguous recorded responses", () => {
    expect(responsesSchema.safeParse([{ text: "same", output: "a" }, { text: " same ", output: "b" }]).success).toBe(false);
    expect(() => new RecordedExtractor([{ text: "", output: "{}" }])).toThrow("nonempty");
    expect(() => new RecordedExtractor([{ text: "same", output: "a" }, { text: " same ", output: "b" }])).toThrow("unique");
  });
  it("replays raw malformed JSON without disguising it", async () => {
    const extractor = new RecordedExtractor([{ text: "broken", output: "{broken" }]);
    await expect(extractor.extract(" broken ")).resolves.toBe("{broken");
    await expect(extractor.extract("unknown")).rejects.toThrow("No recorded response");
  });
});
