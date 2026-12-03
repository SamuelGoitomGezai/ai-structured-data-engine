import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const executable = join(root, "work", "ollama-runtime", "ollama");
try {
  await access(executable, constants.X_OK);
} catch {
  console.error("The project-local Ollama runtime is not installed. See README for the local setup.");
  process.exit(1);
}

const server = spawn(executable, ["serve"], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    OLLAMA_HOST: "127.0.0.1:11434",
    OLLAMA_NO_CLOUD: "1",
    OLLAMA_MODELS: join(root, "work", "ollama-models"),
    OLLAMA_KEEP_ALIVE: "2m",
    OLLAMA_NUM_PARALLEL: "1",
    OLLAMA_MAX_LOADED_MODELS: "1",
    OLLAMA_MAX_QUEUE: "4",
    // Explicit CPU selection also avoids Metal initialization during llama.cpp fitting.
    LLAMA_ARG_DEVICE: "none",
    LLAMA_ARG_N_GPU_LAYERS: "0",
    LLAMA_ARG_FIT: "off"
  }
});
server.on("error", (error) => {
  console.error(`Could not start Ollama: ${error.message}`);
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" || signal === "SIGTERM" ? 0 : 1);
});
