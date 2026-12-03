import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { diagnoseOllama } from "./ollamaExtractor.js";
import { analyzeWorkbench, workbenchExamples, workbenchInputSchema, workbenchModel, type WorkbenchInput, type WorkbenchReport } from "./workbenchAnalysis.js";

const MAX_BODY_BYTES = 50000;
type Dependencies = {
  analyze?: (input: WorkbenchInput) => Promise<WorkbenchReport>;
  diagnose?: typeof diagnoseOllama;
};
const assetNames = { "/": ["index.html", "text/html; charset=utf-8"], "/app.css": ["app.css", "text/css; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/favicon.svg": ["favicon.svg", "image/svg+xml"] } as const;

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function readInput(request: IncomingMessage): Promise<WorkbenchInput> {
  if (request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "Begäran måste innehålla JSON.");
  }
  if (Number(request.headers["content-length"] ?? 0) > MAX_BODY_BYTES) {
    request.resume();
    throw new RequestError(413, "Texten är för stor. Använd högst 10 000 tecken.");
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk as Uint8Array);
    length += bytes.length;
    if (length > MAX_BODY_BYTES) {
      request.resume();
      throw new RequestError(413, "Texten är för stor.");
    }
    chunks.push(bytes);
  }
  let data: unknown;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new RequestError(400, "Begäran innehåller trasig JSON."); }
  const parsed = workbenchInputSchema.safeParse(data);
  if (!parsed.success) throw new RequestError(400, "Ange text, ett giltigt körläge och valet för branschmappning. Högst 10 000 tecken.");
  return parsed.data;
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

/** Loopback only at the entry point; Host and Origin checks also reject browser cross-site requests. */
export async function createWorkbenchServer(dependencies: Dependencies = {}) {
  const assets = new Map(await Promise.all(Object.entries(assetNames).map(async ([route, [name, type]]) =>
    [route, { type, bytes: await readFile(new URL(`../web/${name}`, import.meta.url)) }] as const)));
  const analyze = dependencies.analyze ?? analyzeWorkbench;
  const diagnose = dependencies.diagnose ?? diagnoseOllama;
  let busy = false;
  const server = createServer(async (request, response) => {
    response.setHeader("cache-control", "no-store");
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("content-security-policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const port = request.socket.localPort;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      const topLevelNavigation = request.method === "GET" && request.url === "/"
        && request.headers["sec-fetch-mode"] === "navigate" && request.headers["sec-fetch-dest"] === "document";
      if (!hosts.includes(request.headers.host ?? "") || (request.headers["sec-fetch-site"] === "cross-site" && !topLevelNavigation)) {
        throw new RequestError(403, "Appen kan bara användas direkt på den här datorn.");
      }
      const origin = request.headers.origin;
      if (origin !== undefined && !hosts.map(host => `http://${host}`).includes(origin)) {
        throw new RequestError(403, "Begäran kommer från en annan webbplats.");
      }
      const route = request.url;
      const asset = route ? assets.get(route) : undefined;
      if (asset && (request.method === "GET" || request.method === "HEAD")) {
        response.writeHead(200, { "content-type": asset.type });
        response.end(request.method === "HEAD" ? undefined : asset.bytes);
      } else if (route === "/api/status" && request.method === "GET") {
        const status = await diagnose();
        json(response, 200, {
          modelAvailable: status.available && status.localModels.includes(workbenchModel), model: workbenchModel,
          examples: workbenchExamples.map(({ id, title, text }) => ({ id, title, text }))
        });
      } else if (route === "/api/analyze" && request.method === "POST") {
        if (origin === undefined) throw new RequestError(403, "Öppna appen i webbläsaren för att göra en analys.");
        const input = await readInput(request);
        if (busy) throw new RequestError(429, "En analys pågår redan. Försök igen när den är klar.");
        busy = true;
        try { json(response, 200, await analyze(input)); }
        finally { busy = false; }
      } else if (asset || route === "/api/status" || route === "/api/analyze") {
        throw new RequestError(405, "Den här metoden stöds inte.");
      } else { throw new RequestError(404, "Sidan finns inte."); }
    } catch (error) {
      if (!response.destroyed && !response.headersSent) {
        json(response, error instanceof RequestError ? error.status : 500, {
          ok: false, message: error instanceof RequestError ? error.message : "Något gick fel. Försök igen."
        });
      }
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  return server;
}
