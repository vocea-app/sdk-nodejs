import { describe, expect, it } from "vitest";
import {
  ApiKeyNotAllowedError,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  InsufficientScopeError,
  NotFoundError,
  PaymentRequiredError,
  PermissionDeniedError,
  ProductNotEntitledError,
  RateLimitError,
  ServerError,
  ServiceUnavailableError,
  VoceaAPIError,
  VoceaError,
} from "../src/index.js";
import { jsonResponse, KEY, World } from "./helpers.js";

async function failWith(res: Response | (() => Response)): Promise<VoceaAPIError> {
  const w = new World();
  w.api = () => (typeof res === "function" ? res() : res);
  const err = await w
    .client({ maxRetries: 0 })
    .speech.audios.get("a1", {})
    .catch((e: unknown) => e);
  return err as VoceaAPIError;
}

describe("errores", () => {
  it("formato de la cuenta y de Calls: {error:{code,message,field,details}}", async () => {
    const e = await failWith(
      jsonResponse(
        403,
        { error: { code: "insufficient_scope", message: "Falta el ámbito", field: "x", details: { scope: "speech:generate" } } },
        { "X-Request-Id": "req-1" },
      ),
    );
    expect(e).toBeInstanceOf(InsufficientScopeError);
    expect(e).toBeInstanceOf(PermissionDeniedError);
    expect(e).toBeInstanceOf(VoceaAPIError);
    expect(e).toBeInstanceOf(VoceaError);
    const s = e as InsufficientScopeError;
    expect(s.name).toBe("InsufficientScopeError");
    expect(s.status).toBe(403);
    expect(s.code).toBe("insufficient_scope");
    expect(s.rawCode).toBe("insufficient_scope");
    expect(s.message).toBe("Falta el ámbito");
    expect(s.field).toBe("x");
    expect(s.details).toEqual({ scope: "speech:generate" });
    expect(s.requiredScope).toBe("speech:generate");
    expect(s.requestId).toBe("req-1");
    expect(s.product).toBe("speech");
    expect(s.retryAfter).toBeNull();
    expect(s.toString()).toBe(
      "vocea: speech 403 insufficient_scope: Falta el ámbito (scope: speech:generate) [request_id=req-1]",
    );
    expect(s.toString()).not.toContain(KEY);
  });

  it("formato de Speech con errorCode: se normaliza a minúsculas y se conserva el crudo", async () => {
    const e = await failWith(
      jsonResponse(402, { statusCode: 402, errorCode: "INSUFFICIENT_BALANCE", details: { required: 1 } }),
    );
    expect(e).toBeInstanceOf(PaymentRequiredError);
    expect(e.code).toBe("insufficient_balance");
    expect(e.rawCode).toBe("INSUFFICIENT_BALANCE");
    expect(e.details).toEqual({ required: 1 });
    expect(e.message).toBe("Saldo insuficiente");
  });

  it("Speech con solo {statusCode}: el código sale del estado", async () => {
    const cases: [number, string, new (...a: never[]) => VoceaAPIError][] = [
      [400, "bad_request", BadRequestError],
      [401, "unauthenticated", AuthenticationError],
      [404, "not_found", NotFoundError],
      [409, "conflict", ConflictError],
      [422, "unprocessable_entity", BadRequestError],
      [429, "rate_limited", RateLimitError],
      [500, "internal_error", ServerError],
      [503, "service_unavailable", ServiceUnavailableError],
      [418, "http_418", VoceaAPIError],
    ];
    for (const [status, code, cls] of cases) {
      const e = await failWith(jsonResponse(status, { statusCode: status }));
      expect(e.code).toBe(code);
      expect(e.rawCode).toBe("");
      expect(e).toBeInstanceOf(cls);
      expect(e.details).toEqual({});
    }
  });

  it("clases por código: api_key_not_allowed y product_not_entitled", async () => {
    const a = await failWith(jsonResponse(403, { statusCode: 403, errorCode: "API_KEY_NOT_ALLOWED" }));
    expect(a).toBeInstanceOf(ApiKeyNotAllowedError);
    expect(a.code).toBe("api_key_not_allowed");
    const p = await failWith(jsonResponse(403, { error: { code: "product_not_entitled", message: "x" } }));
    expect(p).toBeInstanceOf(ProductNotEntitledError);
    // Speech responde ORGANIZATION_NOT_FOUND con 403: es PermissionDeniedError, no NotFoundError.
    const o = await failWith(jsonResponse(403, { statusCode: 403, errorCode: "ORGANIZATION_NOT_FOUND" }));
    expect(o).toBeInstanceOf(PermissionDeniedError);
    expect(o).not.toBeInstanceOf(InsufficientScopeError);
  });

  it("429: retryAfter de la cabecera o de details.retry_after_s", async () => {
    const h = await failWith(jsonResponse(429, { error: { code: "rate_limited", message: "x" } }, { "Retry-After": "30" }));
    expect((h as RateLimitError).retryAfter).toBe(30);
    const d = await failWith(
      jsonResponse(429, { error: { code: "rate_limited", message: "x", details: { retry_after_s: 7 } } }),
    );
    expect((d as RateLimitError).retryAfter).toBe(7);
  });

  it("HTML de un 502 ⇒ ServerError con code bad_gateway y cuerpo recortado a 2 KiB", async () => {
    const e = await failWith(new Response(`<html>${"x".repeat(5000)}</html>`, { status: 502 }));
    expect(e).toBeInstanceOf(ServerError);
    expect(e.code).toBe("bad_gateway");
    expect(e.rawCode).toBe("");
    expect(typeof e.body).toBe("string");
    expect((e.body as string).length).toBe(2048);
  });

  it("cuerpo vacío o JSON sin las formas conocidas", async () => {
    const e1 = await failWith(new Response(null, { status: 504 }));
    expect(e1.code).toBe("gateway_timeout");
    expect(e1.body).toBe("");
    const e2 = await failWith(jsonResponse(400, ["raro"]));
    expect(e2.code).toBe("bad_request");
    expect(e2.body).toEqual(["raro"]);
  });

  it("la clave nunca aparece en el mensaje ni en las propiedades del error", async () => {
    const e = await failWith(jsonResponse(401, { statusCode: 401 }));
    expect(JSON.stringify({ ...e, message: e.message })).not.toContain(KEY);
    expect(e.toString()).toBe("vocea: speech 401 unauthenticated: API key ausente, inválida o revocada");
  });

  it("una respuesta 2xx que no es JSON es un error invalid_response", async () => {
    const w = new World();
    w.api = () => new Response("<html>", { status: 200 });
    const e = (await w.client().speech.audios.get("a").catch((x: unknown) => x)) as VoceaAPIError;
    expect(e).toBeInstanceOf(VoceaAPIError);
    expect(e.code).toBe("invalid_response");
  });
});
