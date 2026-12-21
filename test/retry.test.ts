import { describe, expect, it } from "vitest";
import {
  RateLimitError,
  ServerError,
  ServiceUnavailableError,
  VoceaConnectionError,
  VoceaTimeoutError,
} from "../src/index.js";
import { errCode, jsonResponse, KEY, World } from "./helpers.js";

const GEN = { text: "Hola.", language_code: "es-ES", voice_id: "v1" };
const CALL = { agent_id: "a", to: "+573001112233", authorized: true } as const;

describe("reintentos", () => {
  it("503 en un GET se reintenta y acaba bien (espera con jitter: 0,5 s × 2^n)", async () => {
    const w = new World();
    let n = 0;
    w.api = () => (++n < 3 ? jsonResponse(503, { statusCode: 503 }) : jsonResponse(200, []));
    await w.client().speech.models.list();
    expect(n).toBe(3);
    // random() = 1 en el helper ⇒ factor 1,0
    expect(w.sleeps).toEqual([500, 1000]);
  });

  it("503 en audios.generate (POST sin clave) no se reintenta", async () => {
    const w = new World();
    w.api = () => jsonResponse(503, { statusCode: 503 });
    const err = await w.client().speech.audios.generate(GEN).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableError);
    expect(w.apiRequests).toHaveLength(1);
  });

  it("nunca reintenta 503 SETTLEMENT_PENDING, ni siquiera en un GET", async () => {
    const w = new World();
    w.api = () => jsonResponse(503, { statusCode: 503, errorCode: "SETTLEMENT_PENDING" });
    await expect(w.client().speech.audios.get("a1")).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(w.apiRequests).toHaveLength(1);
  });

  it("500 y otros 4xx no se reintentan", async () => {
    for (const status of [500, 400, 404, 402]) {
      const w = new World();
      w.api = () => jsonResponse(status, { statusCode: status });
      await expect(w.client().speech.audios.get("a1")).rejects.toThrow();
      expect(w.apiRequests).toHaveLength(1);
    }
  });

  it("429 con Retry-After: 1 se reintenta (incluso un POST) esperando 1 s", async () => {
    const w = new World();
    let n = 0;
    w.api = () =>
      ++n === 1
        ? jsonResponse(429, { statusCode: 429 }, { "Retry-After": "1" })
        : jsonResponse(201, { id: "a1" });
    const r = await w.client().speech.audios.generate(GEN);
    expect(r).toEqual({ id: "a1" });
    expect(w.sleeps).toEqual([1000]);
  });

  it("429 sin Retry-After no se reintenta", async () => {
    const w = new World();
    w.api = () => jsonResponse(429, { error: { code: "too_many_imports", message: "x" } });
    const err = await w.client().calls.workspaces.get("w1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(w.apiRequests).toHaveLength(1);
  });

  it("Retry-After: 120 no se reintenta y el error lleva retryAfter", async () => {
    const w = new World();
    w.api = () => jsonResponse(429, { statusCode: 429 }, { "Retry-After": "120" });
    const err = (await w.client().speech.models.list().catch((e: unknown) => e)) as RateLimitError;
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfter).toBe(120);
    expect(w.apiRequests).toHaveLength(1);
    expect(w.sleeps).toEqual([]);
  });

  it("Retry-After en forma de fecha HTTP", async () => {
    const w = new World();
    let n = 0;
    const date = new Date(w.clock.t + 3000).toUTCString();
    w.api = () =>
      ++n === 1 ? jsonResponse(429, {}, { "Retry-After": date }) : jsonResponse(200, []);
    await w.client().speech.models.list();
    expect(w.sleeps[0]).toBeGreaterThanOrEqual(2000);
    expect(w.sleeps[0]).toBeLessThanOrEqual(3000);
  });

  it("maxRetries: 0 desactiva los reintentos (cliente y por llamada)", async () => {
    const w = new World();
    w.api = () => jsonResponse(503, {});
    await expect(w.client({ maxRetries: 0 }).speech.models.list()).rejects.toThrow();
    expect(w.apiRequests).toHaveLength(1);

    const w2 = new World();
    w2.api = () => jsonResponse(503, {});
    await expect(w2.client().speech.models.list({ maxRetries: 0 })).rejects.toThrow();
    expect(w2.apiRequests).toHaveLength(1);
  });

  it("agota maxRetries y lanza el último error", async () => {
    const w = new World();
    w.api = () => jsonResponse(502, "<html>bad gateway</html>");
    await expect(w.client().speech.models.list()).rejects.toBeInstanceOf(ServerError);
    expect(w.apiRequests).toHaveLength(3);
  });

  it("calls.create: tras un 503 reintenta con la MISMA Idempotency-Key y lee replayed de la cabecera", async () => {
    const w = new World();
    let n = 0;
    w.api = () =>
      ++n === 1
        ? jsonResponse(503, { error: { code: "platform_unavailable", message: "x" } })
        : jsonResponse(200, { id: "c1", kind: "real" }, { "Idempotency-Replayed": "true" });
    const r = await w.client().calls.calls.create("w1", CALL);
    expect(w.apiRequests).toHaveLength(2);
    const keys = w.apiRequests.map((q) => q.headers.get("idempotency-key"));
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(r.idempotencyKey).toBe(keys[0]);
    expect(r.replayed).toBe(true);
  });

  it("409 idempotency_in_progress se reintenta (POST con clave)", async () => {
    const w = new World();
    let n = 0;
    w.api = () =>
      ++n === 1
        ? jsonResponse(409, { error: { code: "idempotency_in_progress", message: "x" } })
        : jsonResponse(201, { id: "c1" });
    const r = await w.client().calls.calls.create("w1", CALL, { idempotencyKey: "mi-clave" });
    expect(r.idempotencyKey).toBe("mi-clave");
    expect(r.replayed).toBe(false);
    expect(w.apiRequests).toHaveLength(2);
  });

  it("un DELETE o un PATCH no se repiten tras un 503; un PUT sí", async () => {
    const w = new World();
    w.api = () => jsonResponse(503, {});
    await expect(w.client().speech.audios.delete("a")).rejects.toThrow();
    await expect(w.client().speech.voices.update("v", { name: "n" })).rejects.toThrow();
    expect(w.apiRequests).toHaveLength(2);

    const w2 = new World();
    w2.api = () => jsonResponse(503, {});
    await expect(
      w2.client().calls.agents.replace("w1", "a1", { name: "n", voice_id: "v" }),
    ).rejects.toThrow();
    expect(w2.apiRequests).toHaveLength(3);
  });

  it("fallo antes de enviar (ECONNREFUSED/DNS) se reintenta en cualquier método", async () => {
    for (const code of ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"]) {
      const w = new World();
      let n = 0;
      w.api = () => {
        if (++n === 1) throw errCode(code);
        return jsonResponse(201, { id: "a1" });
      };
      await w.client().speech.audios.generate(GEN);
      expect(n).toBe(2);
    }
  });

  it("un corte después de enviar solo se reintenta en métodos seguros", async () => {
    const reset = () => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("reset"), { code: "ECONNRESET" }) });
    const w = new World();
    let n = 0;
    w.api = () => {
      if (++n === 1) throw reset();
      return jsonResponse(200, []);
    };
    await w.client().speech.models.list();
    expect(n).toBe(2);

    const w2 = new World();
    w2.api = () => {
      throw reset();
    };
    const err = await w2.client().speech.audios.generate(GEN).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoceaConnectionError);
    expect(w2.apiRequests).toHaveLength(1);
    expect(String((err as Error).message) + String(err)).not.toContain(KEY);
  });

  it("el plazo vencido lanza VoceaTimeoutError (no se reintenta en un POST sin clave)", async () => {
    const w = new World();
    w.api = (req) => new Promise((_, reject) => {
      // Nunca responde: solo termina cuando el cliente aborta.
      void req;
      setTimeout(() => reject(new DOMException("aborted", "AbortError")), 50);
    });
    const err = await w
      .client({ timeoutMs: 10 })
      .speech.audios.generate(GEN)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoceaTimeoutError);
    expect(err).toBeInstanceOf(VoceaConnectionError);
    expect(w.apiRequests).toHaveLength(1);
  });

  it("la señal del llamador cancela la petición con un AbortError", async () => {
    const w = new World();
    const ctrl = new AbortController();
    w.api = () => {
      ctrl.abort();
      throw new DOMException("aborted", "AbortError");
    };
    const err = await w
      .client()
      .speech.models.list({ signal: ctrl.signal })
      .catch((e: unknown) => e);
    expect((err as Error).name).toBe("AbortError");
    expect(w.apiRequests).toHaveLength(1);
  });
});
