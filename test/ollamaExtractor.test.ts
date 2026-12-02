import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_FILE_BYTES } from "../src/dataFiles.js";
import { runEngine } from "../src/engine.js";
import { demoOutput, demoText } from "../src/mockExtractor.js";
import { diagnoseOllama, OllamaExtractor } from "../src/ollamaExtractor.js";

const local = { name: "fixture:latest", size: 12345, digest: "sha256:test" };
const details = { capabilities: ["completion"], model_info: { "general.architecture": "fixture" } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json" }
});

function provider(output = demoOutput) {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(json({ models: [local] }))
    .mockResolvedValueOnce(json(details))
    .mockResolvedValueOnce(json({ response: output, done: true, done_reason: "stop" }));
  return { fetcher, extractor: new OllamaExtractor(local.name, fetcher) };
}

describe("OllamaExtractor", () => {
  afterEach(() => vi.useRealTimers());

  it("checks local metadata and requests structured JSON on the fixed loopback endpoint", async () => {
    const { fetcher, extractor } = provider();
    await expect(runEngine(demoText, extractor)).resolves.toMatchObject({ ok: true, data: { budget: 50000 } });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "http://127.0.0.1:11434/api/tags", "http://127.0.0.1:11434/api/show", "http://127.0.0.1:11434/api/generate"
    ]);
    const request = fetcher.mock.calls[2]?.[1];
    expect(request).toMatchObject({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) });
    const body = JSON.parse(String(request?.body));
    expect(body).toMatchObject({
      model: local.name, stream: false, options: { temperature: 0, num_predict: 512 },
      format: { anyOf: expect.any(Array) }
    });
    expect(JSON.parse(body.prompt)).toEqual({ text: demoText });
    expect(body.system).toContain("Do not invent missing facts");
    expect(request?.headers).not.toHaveProperty("authorization");
  });

  it.each(["", " fixture:latest", "fixture:cloud", "example-cloud", "https://example.com", "x\ny"])(
    "rejects unsuitable model selection before any request: %j", (name) => {
      const fetcher = vi.fn<typeof fetch>();
      expect(() => new OllamaExtractor(name, fetcher)).toThrow("local model name");
      expect(fetcher).not.toHaveBeenCalled();
    }
  );

  it("blocks a schema-valid invented zero through the real adapter's required evidence policy", async () => {
    const { extractor } = provider(JSON.stringify({ industry: "Bookstore", country: "Denmark", budget: 0, currency: "DKK" }));
    await expect(runEngine("Bookstore in Denmark. Currency: DKK. Budget is undecided.", extractor)).resolves.toMatchObject({
      ok: false, code: "invalid_output", budgetEvidence: { status: "missing" }
    });
  });

  it.each([
    { ...local, remote_host: "https://ollama.com" },
    { ...local, remote_model: "remote-model" },
    { ...local, size: 0 }
  ])("rejects remote/manifest-only entries before generation: %j", async (model) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ models: [model] }));
    await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not download an absent model or silently change its name", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ models: [] }));
    await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    { capabilities: ["embedding"], model_info: { "general.architecture": "fixture" } },
    { capabilities: ["completion"], model_info: {} },
    { ...details, remote_model: "remote-model" }
  ])("requires local text-generation metadata: %j", async (metadata) => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ models: [local] })).mockResolvedValueOnce(json(metadata));
    await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    { response: demoOutput, done: false },
    { response: demoOutput, done: true, done_reason: "length" },
    { response: demoOutput, done: true, error: "private error" },
    { response: 500, done: true }
  ])("rejects incomplete or malformed HTTP envelopes: %j", async (envelope) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ models: [local] }))
      .mockResolvedValueOnce(json(details)).mockResolvedValueOnce(json(envelope));
    await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
  });

  it.each(["null", "{broken", '{"budget":"50000"}'])("still runs Zod validation on model output: %j", async (output) => {
    const { extractor } = provider(output);
    await expect(runEngine(demoText, extractor)).resolves.toMatchObject({ ok: false, code: "invalid_output" });
  });

  it("handles service failure without exposing a server error body", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ error: "private server error" }, 500));
    const result = await runEngine(demoText, new OllamaExtractor(local.name, fetcher));
    expect(result).toMatchObject({ ok: false, code: "extraction_failed" });
    expect(JSON.stringify(result)).not.toContain("private server error");
  });

  it("rejects redirects and non-JSON responses", async () => {
    for (const response of [
      new Response(null, { status: 302, headers: { location: "https://example.com" } }),
      new Response("data", { headers: { "content-type": "application/x-ndjson" } })
    ]) {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
      await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
      expect(fetcher.mock.calls[0]?.[1]?.redirect).toBe("error");
    }
  });

  it("bounds the full HTTP body and cancels oversized responses", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(MAX_FILE_BYTES + 1)); }, cancel
    }), { headers: { "content-type": "application/json" } });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
    await expect(runEngine(demoText, new OllamaExtractor(local.name, fetcher))).resolves.toMatchObject({ ok: false, code: "extraction_failed" });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("propagates the engine deadline to an active HTTP request", async () => {
    vi.useFakeTimers();
    let activeSignal: AbortSignal | undefined;
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      activeSignal = init?.signal ?? undefined;
      activeSignal?.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    const result = runEngine(demoText, new OllamaExtractor(local.name, fetcher), { timeoutMs: 20 });
    await vi.advanceTimersByTimeAsync(20);
    await expect(result).resolves.toMatchObject({ ok: false, code: "extraction_timeout" });
    expect(activeSignal?.aborted).toBe(true);
  });
});

describe("diagnoseOllama", () => {
  it("lists local candidates and blocks remote entries without generating anything", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ models: [local, { ...local, name: "remote", remote_model: "cloud" }] }));
    await expect(diagnoseOllama(fetcher)).resolves.toMatchObject({
      available: true, localModels: [local.name], blockedModels: ["remote"], generationTested: false
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("reports an empty local installation", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ models: [] }));
    await expect(diagnoseOllama(fetcher)).resolves.toMatchObject({ available: true, localModels: [] });
  });
  it("reports an unavailable or incompatible service", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("private detail"));
    const report = await diagnoseOllama(fetcher);
    expect(report).toMatchObject({ available: false, generationTested: false });
    expect(JSON.stringify(report)).not.toContain("private detail");
  });
});
