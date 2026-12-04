import { once } from "node:events";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createWorkbenchServer } from "../src/workbenchServer.js";
import { analyzeWorkbench, workbenchExamples, workbenchModel } from "../src/workbenchAnalysis.js";
import { fingerprintText } from "../src/runMetadata.js";

const input = { text: workbenchExamples[0]!.text, mode: "demo" as const, normalizeIndustry: true };
const diagnose = async () => ({ available: true, localModels: [workbenchModel], blockedModels: [], generationTested: false, message: "Local" });
const servers: Awaited<ReturnType<typeof createWorkbenchServer>>[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  })));
});

async function app(options: Parameters<typeof createWorkbenchServer>[0] = {}) {
  const server = await createWorkbenchServer({ diagnose, ...options });
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: unknown, headers: Record<string, string> = {}) => fetch(`${origin}/api/analyze`, {
    method: "POST", headers: { origin, "content-type": "application/json", ...headers }, body: JSON.stringify(body)
  });
  return { origin, post };
}

describe("local workbench", () => {
  it("serves the complete interface and local assets with restrictive browser headers", async () => {
    const { origin } = await app();
    const page = await fetch(origin);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(await page.text()).toContain('id="analysis-form"');
    for (const [path, type] of [["/app.css", "text/css"], ["/app.js", "text/javascript"], ["/favicon.svg", "image/svg+xml"]]) {
      const response = await fetch(origin + path);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain(type);
    }
  });
  it("offers five honest demo examples and only reports the configured local model", async () => {
    const { origin } = await app();
    const status = await (await fetch(origin + "/api/status")).json();
    expect(status).toMatchObject({ modelAvailable: true, model: workbenchModel });
    expect(status.examples).toHaveLength(5);
    expect(status.examples[0]).not.toHaveProperty("output");
  });
  it("keeps demo available when no local model is running", async () => {
    const { origin, post } = await app({ diagnose: async () => ({ ...await diagnose(), available: false, localModels: [] }) });
    expect((await (await fetch(origin + "/api/status")).json()).modelAvailable).toBe(false);
    expect((await (await post(input)).json()).ok).toBe(true);
  });
  it("uses the existing engine and preserves complete run metadata", async () => {
    const { post } = await app();
    const response = await post(input);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, data: { industry: "Fashion", budget: 50000 },
      budgetEvidence: { status: "supported" }, normalization: { reviewRequired: false },
      run: { provider: { kind: "recorded" }, input: { sha256: fingerprintText(JSON.stringify(input.text)) }, configuration: { verifyBudgetEvidence: true } }
    });
  });
  it("rejects the missing-budget guess while preserving its raw response", async () => {
    const { post } = await app();
    const report = await (await post({ ...input, text: workbenchExamples[3]!.text })).json();
    expect(report).toMatchObject({ ok: false, code: "invalid_output", budgetEvidence: { status: "missing", claimedBudget: 0 }, rawOutput: expect.any(String) });
    expect(report).not.toHaveProperty("data");
    const zero = await (await post({ ...input, text: workbenchExamples[4]!.text })).json();
    expect(zero).toMatchObject({ ok: true, data: { budget: 0 }, budgetEvidence: { status: "supported" } });
  });
  it.each([
    [], { ...input, mode: "cloud" }, { ...input, output: "/tmp/leak.json" },
    { ...input, text: "x".repeat(10001) }, { ...input, normalizeIndustry: "false" }
  ])("rejects unsupported inputs and prevents arbitrary file options", async body => {
    const { post } = await app();
    expect((await post(body)).status).toBe(400);
  });
  it("enforces JSON bodies and rejects oversized requests", async () => {
    const { post } = await app();
    expect((await post(input, { "content-type": "text/plain" })).status).toBe(415);
    expect((await post({ ...input, text: "x".repeat(51000) })).status).toBe(413);
  });
  it("rejects invalid JSON without exposing internals", async () => {
    const { origin } = await app();
    const response = await fetch(origin + "/api/analyze", { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{broken" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, message: expect.any(String) });
  });
  it("blocks cross-site requests and unexpected Host headers", async () => {
    const { origin, post } = await app();
    expect((await post(input, { origin: "https://example.com" })).status).toBe(403);
    // fetch controls Host itself, so send this case through the HTTP client.
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(origin + "/api/status", { headers: { host: "untrusted.example" } }, response => {
        response.resume();
        response.on("end", () => resolve(response.statusCode));
      });
      request.on("error", reject);
      request.end();
    });
    expect(status).toBe(403);
    expect((await fetch(origin + "/api/status", { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await fetch(origin + "/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) })).status).toBe(403);
  });
  it("does not expose local files or accept writes through another route", async () => {
    const { origin } = await app();
    expect((await fetch(origin + "/package.json")).status).toBe(404);
    expect((await fetch(origin + "/api/analyze")).status).toBe(405);
  });
  it("allows following a link into the app while blocking cross-site API access", async () => {
    const { origin } = await app();
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(origin + "/", { headers: {
        "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document"
      } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode)); });
      request.on("error", reject);
      request.end();
    });
    expect(status).toBe(200);
  });
  it("bounds chunked bodies even without a content length", async () => {
    const { origin } = await app();
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(origin + "/api/analyze", { method: "POST", headers: {
        origin, "content-type": "application/json", "transfer-encoding": "chunked"
      } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode)); });
      request.on("error", reject);
      request.end(JSON.stringify({ ...input, text: "x".repeat(51000) }));
    });
    expect(status).toBe(413);
  });
  it("runs only one analysis at a time and releases the slot afterwards", async () => {
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    const { post } = await app({ analyze: async data => { entered(); await waiting; return analyzeWorkbench(data); } });
    const first = post(input);
    await started;
    try { expect((await post(input)).status).toBe(429); }
    finally { release(); }
    expect((await first).status).toBe(200);
    expect((await post(input)).status).toBe(200);
  });
  it("keeps analysis errors private and remains usable after an error", async () => {
    let attempt = 0;
    const { post } = await app({ analyze: async data => {
      if (++attempt === 1) throw new Error("private provider detail");
      return analyzeWorkbench(data);
    } });
    const failed = await post(input);
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("private provider detail");
    expect((await (await post(input)).json()).ok).toBe(true);
  });
  it("preserves pending industry review and local-provider provenance", async () => {
    const text = "Industry: restaurant. Country: Norway. Budget: 100 NOK.";
    const report = await analyzeWorkbench({ ...input, text, mode: "local" }, {
      extract: async () => '{"industry":"restaurant","country":"Norway","budget":100,"currency":"NOK"}'
    });
    expect(report).toMatchObject({ ok: true, normalization: { reviewRequired: true },
      run: { provider: { kind: "ollama", requestedModel: workbenchModel }, configuration: { failOnReview: true, verifyBudgetEvidence: true } }
    });
  });
  it("records the disabled industry review policy without disabling budget checks", async () => {
    const report = await analyzeWorkbench({ ...input, normalizeIndustry: false });
    expect(report).toMatchObject({ ok: true, data: { industry: "Fashion" }, budgetEvidence: { status: "supported" },
      run: { configuration: { normalizeIndustry: false, failOnReview: false, taxonomyVersion: null, verifyBudgetEvidence: true } }
    });
    expect(report).not.toHaveProperty("normalization");
    const missing = await analyzeWorkbench({ ...input, text: workbenchExamples[3]!.text, normalizeIndustry: false });
    expect(missing).toMatchObject({ ok: false, code: "invalid_output", budgetEvidence: { status: "missing" } });
  });
});
