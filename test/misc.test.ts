import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { Pipeline } from "../src/core/http.js";
import { defaultSleep, isPreSendFailure } from "../src/core/retry.js";
import { resolveUpload } from "../src/core/upload.js";
import { VoceaClient, VoceaProductUnavailableError } from "../src/index.js";
import { discoveryDoc, errCode, jsonResponse, KEY, World } from "./helpers.js";

describe("defaultSleep", () => {
  it("espera y resuelve; una señal abortada la cancela", async () => {
    vi.useFakeTimers();
    try {
      const done = vi.fn();
      const p = defaultSleep(1000).then(done);
      await vi.advanceTimersByTimeAsync(999);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await p;
      expect(done).toHaveBeenCalled();

      const ctrl = new AbortController();
      const q = defaultSleep(60_000, ctrl.signal);
      ctrl.abort();
      await expect(q).rejects.toMatchObject({ name: "AbortError" });
      await expect(defaultSleep(10, ctrl.signal)).rejects.toMatchObject({ name: "AbortError" });
      const custom = new AbortController();
      custom.abort(new Error("cancelado"));
      await expect(defaultSleep(10, custom.signal)).rejects.toThrow("cancelado");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reconoce fallos previos al envío, también dentro de AggregateError", () => {
    expect(isPreSendFailure(errCode("ECONNREFUSED"))).toBe(true);
    expect(isPreSendFailure(Object.assign(new Error("x"), { cause: { errors: [{ code: "ENOTFOUND" }] } }))).toBe(true);
    expect(isPreSendFailure(errCode("ECONNRESET"))).toBe(false);
    expect(isPreSendFailure("texto")).toBe(false);
  });
});

describe("resolveUpload", () => {
  it("Blob con y sin nombre, File, bytes y objeto con datos", () => {
    expect(resolveUpload(new Blob(["a"]), "x").filename).toBe("x");
    const f = new File(["a"], "voz.wav", { type: "audio/wav" });
    expect(resolveUpload(f).filename).toBe("voz.wav");
    expect(resolveUpload(new Uint8Array([1, 2])).blob.size).toBe(2);
    expect(resolveUpload({ data: f }).filename).toBe("voz.wav");
    const retyped = resolveUpload({ data: new Blob(["a"], { type: "a/b" }), contentType: "c/d" });
    expect(retyped.blob.type).toBe("c/d");
    expect(resolveUpload({ data: new Blob(["a"], { type: "a/b" }), contentType: "a/b" }).blob.type).toBe("a/b");
  });

  it("rechaza lo que no es un archivo", () => {
    expect(() => resolveUpload("ruta.mp3" as never)).toThrow(TypeError);
    expect(() => resolveUpload({ data: "texto" } as never)).toThrow(TypeError);
  });
});

describe("objetos que no filtran la clave", () => {
  it("util.inspect del cliente y de la tubería", () => {
    const c = new VoceaClient({ apiKey: KEY });
    expect(inspect(c)).toBe("VoceaClient(apiKey=vca_abababab…, accountUrl=https://account.vocea.app)");
    expect(inspect(c.speech)).not.toContain(KEY);
    expect(JSON.stringify(c)).toBe('{"apiKey":"vca_abababab…","accountUrl":"https://account.vocea.app"}');
    const w = new World();
    const p = new Pipeline({
      apiKey: KEY,
      timeoutMs: 1,
      maxRetries: 0,
      userAgent: "x",
      fetch: w.fetch as typeof fetch,
      discovery: undefined as never,
      sleep: async () => {},
      random: () => 0,
      now: Date.now,
    });
    expect(inspect(p)).toBe("[VoceaPipeline]");
    expect(JSON.stringify(p)).toBe('"[VoceaPipeline]"');
  });

  it("sin `fetch` propio usa el fetch global (resuelto al llamar)", async () => {
    const w = new World();
    vi.stubGlobal("fetch", w.fetch);
    const c = new VoceaClient({ apiKey: KEY, accountUrl: "https://acc.test" });
    await c.discovery();
    expect(w.discoveryRequests).toHaveLength(1);
  });
});

describe("callbacks.listAll y otros caminos", () => {
  it("callbacks.listAll sigue el cursor", async () => {
    const w = new World();
    w.api = (req) =>
      req.url.searchParams.get("cursor")
        ? jsonResponse(200, { items: [{ id: "b" }], next_cursor: null, technical_hold: 0 })
        : jsonResponse(200, { items: [{ id: "a" }], next_cursor: "x", technical_hold: 0 });
    const ids: string[] = [];
    for await (const cb of w.client().calls.callbacks.listAll("w1", { status: ["scheduled"] })) ids.push(cb.id);
    expect(ids).toEqual(["a", "b"]);
  });

  it("si el producto desaparece del descubrimiento tras un fallo previo al envío, se lanza ProductUnavailable", async () => {
    const w = new World();
    let gone = false;
    w.discovery = () =>
      jsonResponse(200, discoveryDoc(gone ? { products: [] } : {}), { "Cache-Control": "max-age=3600" });
    w.api = () => {
      gone = true;
      throw errCode("ECONNREFUSED");
    };
    await expect(w.client().speech.models.list()).rejects.toBeInstanceOf(VoceaProductUnavailableError);
  });

  it("si la cuenta no responde al refrescar tras un fallo previo al envío, se sigue con la base anterior", async () => {
    const w = new World();
    let n = 0;
    w.discovery = () => {
      if (w.discoveryRequests.length > 1) throw errCode("ECONNREFUSED");
      return jsonResponse(200, discoveryDoc(), { "Cache-Control": "max-age=3600" });
    };
    w.api = () => (++n === 1 ? (() => { throw errCode("ECONNREFUSED"); })() : jsonResponse(200, []));
    await w.client().speech.models.list();
    expect(n).toBe(2);
  });

  it("errores de Speech con message de texto o lista", async () => {
    const w = new World();
    w.api = () => jsonResponse(400, { statusCode: 400, message: ["a inválido", "b inválido"] });
    await expect(w.client({ maxRetries: 0 }).speech.models.list()).rejects.toMatchObject({
      code: "bad_request",
      message: "a inválido, b inválido",
    });
    w.api = () => jsonResponse(400, { statusCode: 400, message: "texto" });
    await expect(w.client({ maxRetries: 0 }).speech.models.list()).rejects.toMatchObject({ message: "texto" });
  });

  it("la señal ya abortada corta antes de enviar", async () => {
    const w = new World();
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(w.client().speech.models.list({ signal: ctrl.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(w.apiRequests).toHaveLength(0);
  });
});
