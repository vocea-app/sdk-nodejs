import { describe, expect, it } from "vitest";
import { VoceaDiscoveryError, VoceaProductUnavailableError } from "../src/index.js";
import {
  CALLS_BASE,
  discoveryDoc,
  errCode,
  jsonResponse,
  SPEECH_BASE,
  World,
} from "./helpers.js";

const cc = (n: number) => ({ "Cache-Control": `public, max-age=${n}`, ETag: '"v1"' });

describe("descubrimiento", () => {
  it("50 llamadas concurrentes hacen una sola petición", async () => {
    const w = new World();
    w.api = () => jsonResponse(200, []);
    const c = w.client();
    await Promise.all(Array.from({ length: 50 }, () => c.speech.models.list()));
    expect(w.discoveryRequests).toHaveLength(1);
    expect(w.apiRequests).toHaveLength(50);
  });

  it("devuelve el documento y los productos", async () => {
    const w = new World();
    const c = w.client();
    const doc = await c.discovery();
    expect(doc.version).toBe(1);
    expect(doc.account.api_base_url).toBe("https://acc.test/api/v1");
    expect((await c.products()).map((p) => p.code)).toEqual(["calls", "speech"]);
  });

  it("usa la caché mientras dure max-age y revalida con If-None-Match + 304", async () => {
    const w = new World();
    w.discovery = (req) =>
      req.headers.get("if-none-match") === '"v1"'
        ? new Response(null, { status: 304, headers: cc(60) })
        : jsonResponse(200, discoveryDoc(), cc(60));
    const c = w.client();
    await c.discovery();
    w.clock.t += 59_000;
    await c.discovery();
    expect(w.discoveryRequests).toHaveLength(1);

    w.clock.t += 2_000; // 61 s: caducó
    const doc = await c.discovery();
    expect(w.discoveryRequests).toHaveLength(2);
    expect(w.discoveryRequests[1]!.headers.get("if-none-match")).toBe('"v1"');
    expect(doc.products).toHaveLength(2);

    // El 304 renueva la vida con su propio Cache-Control.
    w.clock.t += 59_000;
    await c.discovery();
    expect(w.discoveryRequests).toHaveLength(2);
  });

  it("acota max-age a [30 s, 3600 s]; sin max-age son 300 s", async () => {
    for (const [header, aliveAt, deadAt] of [
      ["max-age=1", 29_000, 31_000],
      ["max-age=99999", 3_599_000, 3_601_000],
      [undefined, 299_000, 301_000],
    ] as const) {
      const w = new World();
      w.discovery = () =>
        jsonResponse(200, discoveryDoc(), header ? { "Cache-Control": header } : {});
      const c = w.client();
      await c.discovery();
      w.clock.t += aliveAt;
      await c.discovery();
      expect(w.discoveryRequests).toHaveLength(1);
      w.clock.t += deadAt - aliveAt;
      await c.discovery();
      expect(w.discoveryRequests).toHaveLength(2);
    }
  });

  it("refreshDiscovery salta la caché", async () => {
    const w = new World();
    const c = w.client();
    await c.discovery();
    await c.refreshDiscovery();
    expect(w.discoveryRequests).toHaveLength(2);
  });

  it("usa la copia caducada si la revalidación falla (<24 h) y no insiste antes de 30 s", async () => {
    const w = new World();
    const c = w.client();
    w.api = () => jsonResponse(200, []);
    await c.discovery();
    w.discovery = () => jsonResponse(503, { error: { code: "down" } });
    w.clock.t += 61_000;
    expect((await c.discovery()).products).toHaveLength(2);
    expect(w.discoveryRequests).toHaveLength(2);
    // Dentro de los 30 s siguientes no se vuelve a pedir.
    w.clock.t += 10_000;
    await c.speech.models.list();
    expect(w.discoveryRequests).toHaveLength(2);
    // Pasados los 30 s, lo reintenta.
    w.clock.t += 25_000;
    await c.discovery();
    expect(w.discoveryRequests).toHaveLength(3);
  });

  it("pasadas 24 h de caducada lanza VoceaDiscoveryError con la causa", async () => {
    const w = new World();
    const c = w.client();
    await c.discovery();
    w.discovery = () => {
      throw errCode("ECONNREFUSED");
    };
    w.clock.t += 60_000 + 24 * 3600_000 + 1;
    const err = await c.discovery().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoceaDiscoveryError);
    expect((err as Error).message).toContain("no se pudo leer el descubrimiento de https://acc.test");
    expect((err as Error).cause).toBeDefined();
  });

  it("sin copia, una cuenta caída lanza VoceaDiscoveryError", async () => {
    const w = new World();
    w.discovery = () => jsonResponse(500, "x");
    await expect(w.client().speech.models.list()).rejects.toBeInstanceOf(VoceaDiscoveryError);
  });

  it("version distinta de 1 es un error que pide actualizar el SDK", async () => {
    const w = new World();
    w.discovery = () => jsonResponse(200, discoveryDoc({ version: 2 }));
    await expect(w.client().discovery()).rejects.toThrow(/versión del descubrimiento no soportada: 2; actualiza el SDK/);
  });

  it("rechaza documentos mal formados", async () => {
    for (const doc of [
      [],
      { version: 1, products: [] },
      { version: 1, account: { api_base_url: "no-url" }, products: [] },
      { version: 1, account: { api_base_url: "https://a.test/api/v1" }, products: "x" },
    ]) {
      const w = new World();
      w.discovery = () => jsonResponse(200, doc);
      await expect(w.client().discovery()).rejects.toBeInstanceOf(VoceaDiscoveryError);
    }
    const w = new World();
    w.discovery = () => new Response("<html>", { status: 200 });
    await expect(w.client().discovery()).rejects.toBeInstanceOf(VoceaDiscoveryError);
  });

  it("ignora los productos mal formados sin tumbar al resto y los campos nuevos", async () => {
    const w = new World();
    w.discovery = () =>
      jsonResponse(
        200,
        discoveryDoc({
          nuevo: 1,
          products: [
            null,
            { code: "", api_base_url: "https://x.test/api/v1" },
            { code: "sin-base" },
            { code: "speech", name: "Speech", api_base_url: `${SPEECH_BASE}/`, app_url: "", extra: true },
          ],
        }),
      );
    const c = w.client();
    const products = await c.products();
    expect(products.map((p) => p.code)).toEqual(["speech"]);
    // Se quita la barra final de la base.
    expect(products[0]!.api_base_url).toBe(SPEECH_BASE);
  });

  it("una base http:// remota se trata como producto inexistente", async () => {
    const w = new World();
    w.discovery = () =>
      jsonResponse(
        200,
        discoveryDoc({
          products: [{ code: "speech", name: "S", api_base_url: "http://speech.test/api/v1", app_url: "" }],
        }),
      );
    const c = w.client();
    await expect(c.speech.models.list()).rejects.toBeInstanceOf(VoceaProductUnavailableError);
    expect(w.apiRequests).toHaveLength(0);
  });

  it("con accountUrl local se admiten bases http:// locales", async () => {
    const w = new World();
    w.discovery = () =>
      jsonResponse(
        200,
        discoveryDoc({
          account: { api_base_url: "http://localhost:9/api/v1", app_url: "" },
          products: [{ code: "speech", name: "S", api_base_url: "http://127.0.0.1:9/api/v1", app_url: "" }],
        }),
      );
    w.api = () => jsonResponse(200, []);
    const c = w.client({ accountUrl: "http://localhost:3000" });
    // El fetch falso enruta por ruta, no por host: basta con que no lo ignore.
    await c.speech.models.list();
    expect(w.apiRequests[0]!.url.href).toBe("http://127.0.0.1:9/api/v1/tts-models");
  });

  it("producto ausente: VoceaProductUnavailableError sin ninguna petición a otro host, y reaparece sin reiniciar", async () => {
    const w = new World();
    w.discovery = () =>
      jsonResponse(200, discoveryDoc({ products: [] }), { "Cache-Control": "max-age=30" });
    const c = w.client();
    const err = await c.speech.models.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoceaProductUnavailableError);
    expect((err as VoceaProductUnavailableError).product).toBe("speech");
    expect((err as Error).message).toBe(
      "el producto «speech» no está publicado en el descubrimiento de https://acc.test",
    );
    expect(w.apiRequests).toHaveLength(0);
    expect(w.requests.every((r) => r.url.host === "acc.test")).toBe(true);

    // Ahora aparece.
    w.discovery = () => jsonResponse(200, discoveryDoc(), { "Cache-Control": "max-age=30" });
    w.api = () => jsonResponse(200, []);
    w.clock.t += 31_000;
    await c.speech.models.list();
    expect(w.apiRequests[0]!.url.href).toBe(`${SPEECH_BASE}/tts-models`);
  });

  it("host movido: falla antes de enviar, refresca el descubrimiento y reintenta en la base nueva", async () => {
    const w = new World();
    let moved = false;
    w.discovery = () =>
      jsonResponse(
        200,
        discoveryDoc({
          products: [
            {
              code: "speech",
              name: "S",
              api_base_url: moved ? "https://speech2.test/api/v1" : SPEECH_BASE,
              app_url: "",
            },
            { code: "calls", name: "C", api_base_url: CALLS_BASE, app_url: "" },
          ],
        }),
        { "Cache-Control": "max-age=3600" },
      );
    w.api = (req) => {
      if (req.url.host === "speech.test") {
        moved = true;
        throw errCode("ENOTFOUND");
      }
      return jsonResponse(200, [{ id: "m" }]);
    };
    const c = w.client();
    const models = await c.speech.models.list();
    expect(models).toEqual([{ id: "m" }]);
    expect(w.apiRequests.map((r) => r.url.host)).toEqual(["speech.test", "speech2.test"]);
    expect(w.discoveryRequests).toHaveLength(2);
  });
});
