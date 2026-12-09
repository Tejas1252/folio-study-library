import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const env = { ...process.env };
const localCertificate = fileURLToPath(new URL("../.wrangler/local-research-ca.pem", import.meta.url));
if (!env.NODE_EXTRA_CA_CERTS && existsSync(localCertificate)) {
  env.NODE_EXTRA_CA_CERTS = localCertificate;
}

const model = env.FOLIO_OLLAMA_MODEL || "qwen3.5:9b";
let modelArgs = [];
try {
  const response = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(1500) });
  if (response.ok && !/cloud/i.test(model)) {
    modelArgs = ["--var", `FOLIO_OLLAMA_MODEL:${model}`];
  }
} catch {
  // Folio can still create a quick summary when the local model is unavailable.
}

const cli = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const preview = spawn(process.execPath, [
  cli, "dev", "--config", "dist/server/wrangler.json", "--local",
  "--persist-to", ".wrangler/standalone", ...modelArgs, ...process.argv.slice(2),
], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => preview.kill(signal));
preview.on("error", error => { console.error(error.message); process.exitCode = 1; });
preview.on("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
