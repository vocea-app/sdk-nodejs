import { afterEach, describe, expect, it, vi } from "vitest";
import { VoceaClient, VoceaConfigError, VERSION } from "../src/index.js";
import { ACCOUNT_BASE, jsonResponse, KEY, World } from "./helpers.js";

describe("construcción", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sin clave lanza VoceaConfigError", () => {
    vi.stubEnv("VOCEA_API_KEY", "");
    expect(() => new VoceaClient()).toThrow(VoceaConfigError);
  });

  it("una clave sin el prefijo vca_ lanza VoceaConfigError", () => {
    expect(() => new VoceaClient({ apiKey: "sk_live_123" })).toThrow(/no es una clave de API de Vocea/);
  });

  it("lee VOCEA_API_KEY y VOCEA_ACCOUNT_URL; el argumento manda sobre el entorno", async () => {
    vi.stubEnv("VOCEA_API_KEY", KEY);
    vi.stubEnv("VOCEA_ACCOUNT_URL", "https://env.test/");
    const w = new World();
    const c = new VoceaClient({ fetch: w.fetch as typeof fetch });
    await c.discovery();
    expect(w.requests[0]?.url.href).toBe("https://env.test/.well-known/vocea.json");

    const w2 = new World();
    const c2 = new VoceaClient({
      accountUrl: "https://arg.test",
      fetch: w2.fetch as typeof fetch,
    });
    await c2.discovery();
    expect(w2.requests[0]?.url.href).toBe("https://arg.test/.well-known/vocea.json");
  });

  it("acepta http:// solo hacia localhost, 127.0.0.1 y [::1]", () => {
    expect(() => new VoceaClient({ apiKey: KEY, accountUrl: "http://acc.test" })).toThrow(
      VoceaConfigError,
    );
    for (const u of ["http://localhost:3000", "http://127.0.0.1:1", "http://[::1]:8080"]) {
      expect(() => new VoceaClient({ apiKey: KEY, accountUrl: u })).not.toThrow();
    }
    expect(() => new VoceaClient({ apiKey: KEY, accountUrl: "no es una url" })).toThrow(
      VoceaConfigError,
    );
  });

  it("valida timeoutMs y maxRetries", () => {
    expect(() => new VoceaClient({ apiKey: KEY, timeoutMs: 0 })).toThrow(VoceaConfigError);
    expect(() => new VoceaClient({ apiKey: KEY, maxRetries: -1 })).toThrow(VoceaConfigError);
    expect(() => new VoceaClient({ apiKey: KEY, maxRetries: 1.5 })).toThrow(VoceaConfigError);
  });

  it("construir no hace ninguna petición de red", () => {
    const w = new World();
    w.client();
    expect(w.requests).toHaveLength(0);
  });

  it("la clave no aparece en toString, JSON, inspect ni en los objetos internos", () => {
    const c = new VoceaClient({ apiKey: KEY });
    const dump = [
      String(c),
      JSON.stringify(c),
      JSON.stringify(c.speech),
      JSON.stringify(c.account.wallet),
      JSON.stringify(c.calls.agents),
    ].join("\n");
    expect(dump).not.toContain(KEY);
    expect(dump).not.toContain(KEY.slice(12));
    expect(String(c)).toContain("vca_abababab…");
  });
});

describe("cabeceras", () => {
  it("envía Authorization, User-Agent con versión y Accept; no manda la clave al descubrimiento", async () => {
    const w = new World();
    w.api = () => jsonResponse(200, { id: "u1" });
    await w.client({ appInfo: "mi-app/1.2.3" }).account.me();

    const disc = w.discoveryRequests[0]!;
    expect(disc.headers.get("authorization")).toBeNull();
    expect(disc.headers.get("accept")).toBe("application/json");

    const req = w.apiRequests[0]!;
    expect(req.url.href).toBe(`${ACCOUNT_BASE}/me`);
    expect(req.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(req.headers.get("accept")).toBe("application/json");
    const ua = req.headers.get("user-agent")!;
    expect(ua).toBe(`vocea-sdk-node/${VERSION} node/${process.versions.node} mi-app/1.2.3`);
    expect(req.headers.get("content-type")).toBeNull();
    expect(req.headers.get("idempotency-key")).toBeNull();
    // Ninguna cabecera X-… propia.
    expect([...req.headers.keys()].filter((k) => k.startsWith("x-"))).toEqual([]);
  });

  it("Content-Type JSON solo cuando hay cuerpo", async () => {
    const w = new World();
    w.api = () => jsonResponse(201, { checkout_id: "c", checkout_url: "https://pay" });
    await w.client().account.billing.createCheckout({ packageId: "p", organizationId: "o1" });
    expect(w.apiRequests[0]!.headers.get("content-type")).toBe("application/json");
  });
});
