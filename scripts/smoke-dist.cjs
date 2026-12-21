// Prueba de humo del paquete construido, sin red: `node scripts/smoke-dist.cjs cjs|esm`.
// Un único fichero para los dos formatos: CJS con require() y ESM con import() dinámico.
"use strict";
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function main() {
  const mode = process.argv[2];
  const sdk =
    mode === "esm"
      ? await import(pathToFileURL(path.resolve(__dirname, "../dist/index.mjs")).href)
      : require("../dist/index.js");

  const need = [
    "VoceaClient", "VoceaError", "VoceaAPIError", "VoceaConfigError", "VoceaDiscoveryError",
    "VoceaProductUnavailableError", "InsufficientScopeError", "verifyWebhook", "Scopes",
    "VERSION", "standardParams", "premiumParams", "studioParams",
  ];
  for (const n of need) if (sdk[n] === undefined) throw new Error("falta la exportación " + n);
  if (sdk.VERSION !== require("../package.json").version) throw new Error("VERSION no coincide con package.json");

  const KEY = "vca_" + "0".repeat(64);
  const doc = {
    version: 1,
    account: { api_base_url: "https://acc.test/api/v1", app_url: "" },
    products: [{ code: "speech", name: "Speech", api_base_url: "https://speech.test/api/v1", app_url: "" }],
  };
  const seen = [];
  const fakeFetch = async (url) => {
    seen.push(String(url));
    const body = new URL(String(url)).pathname === "/.well-known/vocea.json" ? doc : [{ id: "m1" }];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const c = new sdk.VoceaClient({ apiKey: KEY, accountUrl: "https://acc.test", fetch: fakeFetch });
  for (const ns of ["account", "speech", "calls"]) if (!c[ns]) throw new Error("falta el espacio " + ns);
  if (typeof c.webhooks.verify !== "function") throw new Error("falta webhooks.verify");
  if (seen.length !== 0) throw new Error("construir el cliente no debe hacer red");
  if (String(c).includes(KEY)) throw new Error("la clave no debe aparecer en toString");

  const models = await c.speech.models.list();
  if (models[0].id !== "m1") throw new Error("respuesta inesperada");
  if (seen.length !== 2 || !seen[0].endsWith("/.well-known/vocea.json") || seen[1] !== "https://speech.test/api/v1/tts-models") {
    throw new Error("rutas inesperadas: " + seen.join(", "));
  }
  try {
    await c.calls.templates.list();
    throw new Error("calls debía faltar");
  } catch (e) {
    if (!(e instanceof sdk.VoceaProductUnavailableError)) throw e;
  }
  console.log("  " + mode.toUpperCase() + " ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
