import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { createWorkbenchServer } from "./workbenchServer.js";
import { diagnoseOllama } from "./ollamaExtractor.js";

const server = await createWorkbenchServer();
let modelProcess: ChildProcess | undefined;
let stopping = false;
server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(error.code === "EADDRINUSE" ? "Port 3210 är upptagen. Kontrollera om Forma redan är öppen på http://127.0.0.1:3210." : "Appen kunde inte starta.");
  process.exitCode = 1;
  modelProcess?.kill("SIGTERM");
});
server.listen(3210, "127.0.0.1", async () => {
  console.log("Forma är redo: http://127.0.0.1:3210");
  console.log("Avsluta med Ctrl+C. Appen använder inga betalda API-tjänster.");
  if (!(await diagnoseOllama()).available && !stopping) {
    try {
      // Start only the already-installed project runtime; never install or download a model.
      await access(join(process.cwd(), "work/ollama-runtime/ollama"), constants.X_OK);
      await access(join(process.cwd(), "work/ollama-models/manifests"));
      if (stopping) return;
      modelProcess = spawn(process.execPath, ["scripts/serve-local.mjs"], { cwd: process.cwd(), stdio: "ignore" });
      modelProcess.on("error", () => { console.log("Lokal AI kunde inte starta. Demoläget fungerar fortfarande."); });
    } catch { console.log("Ingen projektlokal modell hittades. Demoläget är redo."); }
  }
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    modelProcess?.kill("SIGTERM");
    server.close();
    server.closeIdleConnections();
  });
}
