import app from "../src/index";

async function loadDevVars(): Promise<Record<string, string>> {
  const values: Record<string, string> = {};
  const file = Bun.file(".dev.vars");
  if (!(await file.exists())) return values;

  for (const rawLine of (await file.text()).split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

const vars = await loadDevVars();
const erpApiUrl = vars.ERP_API_URL;
const port = Number(process.env.DEV_WORKER_PORT || "8787");

if (!erpApiUrl) {
  console.error("Falta ERP_API_URL en .dev.vars.");
  process.exit(1);
}

const env = {
  ...vars,
  ENVIRONMENT: "development",
  ERP_API_URL: erpApiUrl,
  ERP_ALLOW_INSECURE_HTTP: "true",
  ERP_SCHEMA_CONFIRMED: "true",
  LOOKUP_LIMITER: { limit: async () => ({ success: true }) },
  ASSETS: {
    fetch: async (request: Request) => {
      const url = new URL(request.url);
      const relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const path = relativePath || "index.html";
      if (path.includes(".."))
        return new Response("Not found", { status: 404 });
      const file = Bun.file(`public/${path}`);
      if (!(await file.exists()))
        return new Response("Not found", { status: 404 });
      return new Response(file);
    },
  },
};

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(request) {
    const started = Date.now();
    const path = new URL(request.url).pathname;
    return app
      .fetch(request, env)
      .then((response) => {
        console.log(
          `[dev] ${request.method} ${path} -> ${response.status} (${Date.now() - started}ms)`,
        );
        return response;
      })
      .catch((error) => {
        console.error(
          `[dev] ${request.method} ${path} -> uncaught (${Date.now() - started}ms): ${error instanceof Error ? error.message : "unknown error"}`,
        );
        throw error;
      });
  },
});

console.log(`ERP Quick Inspector local: ${server.url}`);
console.log(`ERP upstream: ${new URL(erpApiUrl).origin}`);

function shutdown() {
  server.stop();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
