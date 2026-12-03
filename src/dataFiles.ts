import { open, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { z } from "zod";
import { engineErrorCodes } from "./engine.js";
import { structuredDataSchema } from "./schema.js";

export const MAX_FILE_BYTES = 2_000_000;

const id = z.string().trim().min(1).max(100);
const batchItem = z.object({ id, text: z.string() }).strict();
export const batchSchema = z.array(batchItem).min(1).max(1000).superRefine((items, ctx) => {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    ctx.addIssue({ code: "custom", message: "IDs must be unique" });
  }
});

export const casesSchema = z.array(z.object({
  id,
  text: z.string(),
  expected: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), data: structuredDataSchema }).strict(),
    z.object({ ok: z.literal(false), code: z.enum(engineErrorCodes) }).strict()
  ])
}).strict()).min(1).max(1000).superRefine((items, ctx) => {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    ctx.addIssue({ code: "custom", message: "IDs must be unique" });
  }
});

export const responsesSchema = z.array(z.object({
  text: z.string().trim().min(1), output: z.string()
}).strict()).min(1).max(1000).superRefine((items, ctx) => {
  if (new Set(items.map((item) => item.text)).size !== items.length) {
    ctx.addIssue({ code: "custom", message: "Response inputs must be unique" });
  }
});

export async function readTextFile(filename: string): Promise<string> {
  // Avoid blocking on a FIFO before stat can reject non-regular input files.
  const file = await open(filename, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new Error("Input must be a regular file");
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > MAX_FILE_BYTES) throw new Error(`Input file exceeds ${MAX_FILE_BYTES} bytes`);
    return buffer.subarray(0, length).toString("utf8");
  } finally {
    await file.close();
  }
}

export async function readJsonFile(filename: string): Promise<unknown> {
  const text = await readTextFile(filename);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("File does not contain valid JSON");
  }
}

/** Explicitly avoid overwriting an existing report or the user's input file. */
export async function saveReport(filename: string, report: unknown): Promise<void> {
  await writeFile(filename, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
}
