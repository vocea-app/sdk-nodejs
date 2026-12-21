import type { Discovery, FetchLike } from "./discovery.js";
import {
  buildAPIError,
  parseRetryAfter,
  VoceaAPIError,
  VoceaConnectionError,
  VoceaProductUnavailableError,
  VoceaTimeoutError,
} from "./errors.js";
import {
  abortReason,
  backoffMs,
  isPreSendFailure,
  isSafeToRepeat,
  MAX_RETRY_AFTER_S,
  type SleepFn,
} from "./retry.js";

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[];

/** Opciones por petición que admite todo método de red. */
export interface RequestOptions {
  /** Plazo total de esta petición (incluida la lectura del cuerpo salvo en descargas). */
  timeoutMs?: number;
  /** Cancela la petición (y la espera entre reintentos). */
  signal?: AbortSignal;
  /** Reintentos de esta llamada (0 los desactiva). */
  maxRetries?: number;
}

/** Opciones de los métodos que aceptan `Idempotency-Key` (solo Calls: crear llamada y crear pedidos). */
export interface IdempotentRequestOptions extends RequestOptions {
  /**
   * Clave de idempotencia (1–128 caracteres ASCII imprimibles, recordada 24 h). Si no se pasa,
   * el SDK genera un UUID v4 y lo mantiene igual en todos los reintentos de la llamada.
   */
  idempotencyKey?: string;
}

/** Opciones de la puerta genérica `request()`. */
export interface GenericRequestOptions extends RequestOptions {
  query?: Record<string, QueryValue>;
  json?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  /** Con clave, un POST se considera repetible tras un fallo (no se genera sola). */
  idempotencyKey?: string;
}

export interface PipelineConfig {
  apiKey: string;
  timeoutMs: number;
  maxRetries: number;
  userAgent: string;
  fetch: FetchLike;
  discovery: Discovery;
  sleep: SleepFn;
  random: () => number;
  now: () => number;
}

export interface CallResult<T> {
  data: T;
  status: number;
  headers: Headers;
}

type Outcome =
  | { ok: true; status: number; headers: Headers; response: Response; data: unknown }
  | {
      ok: false;
      error: unknown;
      /** ¿Se puede reintentar este fallo? */
      retry: boolean;
      /** Segundos que pide el servidor (cabecera `Retry-After`). */
      retryAfterS: number | null;
      preSend: boolean;
    };

function buildQuery(query: Record<string, QueryValue> | undefined): string {
  if (!query) return "";
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      usp.set(k, v.join(","));
    } else {
      usp.set(k, String(v));
    }
  }
  const s = usp.toString();
  return s ? `?${s}` : "";
}

/**
 * Tubería única: todos los métodos de `account`, `speech` y `calls` pasan por aquí.
 * Resuelve el host por descubrimiento, autentica, reintenta y traduce errores.
 */
export class Pipeline {
  readonly #cfg: PipelineConfig;

  constructor(cfg: PipelineConfig) {
    this.#cfg = cfg;
  }

  /** Nunca expone la clave si alguien imprime o serializa el objeto. */
  toJSON(): string {
    return "[VoceaPipeline]";
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return "[VoceaPipeline]";
  }

  /** Llamada JSON: devuelve el cuerpo decodificado (`undefined` en 204 o cuerpo vacío). */
  async json<T = unknown>(
    product: string,
    method: string,
    path: string,
    opts: GenericRequestOptions = {},
  ): Promise<T> {
    return (await this.jsonFull<T>(product, method, path, opts)).data;
  }

  /** Igual que `json`, pero con estado y cabeceras (p. ej. `Idempotency-Replayed`). */
  async jsonFull<T = unknown>(
    product: string,
    method: string,
    path: string,
    opts: GenericRequestOptions = {},
  ): Promise<CallResult<T>> {
    const r = await this.#execute(product, method, path, opts, false);
    return { data: r.data as T, status: r.status, headers: r.headers };
  }

  /** Descarga: devuelve la `Response` ya comprobada (`ok`). El plazo cubre solo hasta las cabeceras. */
  async raw(
    product: string,
    method: string,
    path: string,
    opts: GenericRequestOptions = {},
  ): Promise<Response> {
    return (await this.#execute(product, method, path, opts, true)).response;
  }

  async #execute(
    product: string,
    method: string,
    path: string,
    opts: GenericRequestOptions,
    raw: boolean,
  ): Promise<Extract<Outcome, { ok: true }>> {
    if (!path.startsWith("/")) {
      throw new TypeError(`path debe empezar por «/»: ${path}`);
    }
    const cfg = this.#cfg;
    const maxRetries = opts.maxRetries ?? cfg.maxRetries;
    const timeoutMs = opts.timeoutMs ?? cfg.timeoutMs;
    const safe = isSafeToRepeat(method, opts.idempotencyKey);
    const upper = method.toUpperCase();

    const headers: Record<string, string> = { ...opts.headers };
    headers["User-Agent"] = cfg.userAgent;
    headers["Authorization"] = `Bearer ${cfg.apiKey}`;
    if (!raw) headers["Accept"] = "application/json";
    let body: string | FormData | undefined;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.form) {
      body = opts.form;
    }
    if (opts.idempotencyKey !== undefined) headers["Idempotency-Key"] = opts.idempotencyKey;

    const query = buildQuery(opts.query);
    let base = await cfg.discovery.baseUrl(product);
    let refreshed = false;

    for (let attempt = 0; ; attempt++) {
      if (opts.signal?.aborted) throw abortReason(opts.signal);

      const outcome = await this.#once(
        product,
        upper,
        `${base}${path}${query}`,
        headers,
        body,
        timeoutMs,
        opts.signal,
        safe,
        opts.idempotencyKey !== undefined,
        raw,
      );
      if (outcome.ok) return outcome;

      const canRetry =
        outcome.retry &&
        attempt < maxRetries &&
        (outcome.retryAfterS === null || outcome.retryAfterS <= MAX_RETRY_AFTER_S);
      if (!canRetry) throw outcome.error;

      const wait =
        outcome.retryAfterS !== null
          ? outcome.retryAfterS * 1000
          : backoffMs(attempt, cfg.random);
      await cfg.sleep(wait, opts.signal);

      if (outcome.preSend && !refreshed) {
        // El host pudo haberse movido: se vuelve a leer el descubrimiento una vez.
        refreshed = true;
        try {
          base = await cfg.discovery.refreshedBaseUrl(product);
        } catch (e) {
          // Si el producto desapareció del documento, ese es el error útil. Una cuenta
          // inalcanzable no lo es: se sigue con la base anterior.
          if (e instanceof VoceaProductUnavailableError) throw e;
        }
      }
    }
  }

  async #once(
    product: string,
    method: string,
    url: string,
    headers: Record<string, string>,
    body: string | FormData | undefined,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    safe: boolean,
    hasKey: boolean,
    raw: boolean,
  ): Promise<Outcome> {
    const cfg = this.#cfg;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    let keepListener = false;

    try {
      let res: Response;
      let text = "";
      try {
        res = await cfg.fetch(url, { method, headers, body, signal: controller.signal });
        if (raw && res.ok) {
          // Descarga: el plazo cubre solo hasta las cabeceras; el cuerpo lo lee el llamador.
          clearTimeout(timer);
          keepListener = true;
          return { ok: true, status: res.status, headers: res.headers, response: res, data: undefined };
        }
        text = await res.text();
      } catch (e) {
        if (timedOut) {
          return {
            ok: false,
            error: new VoceaTimeoutError(
              `la petición a ${product} superó el plazo de ${timeoutMs} ms`,
              { cause: e },
            ),
            retry: safe,
            retryAfterS: null,
            preSend: false,
          };
        }
        if (signal?.aborted) throw abortReason(signal);
        const preSend = isPreSendFailure(e);
        return {
          ok: false,
          error: new VoceaConnectionError(
            `no se pudo conectar con ${product}: ${e instanceof Error ? e.message : String(e)}`,
            { cause: e },
          ),
          retry: preSend || safe,
          retryAfterS: null,
          preSend,
        };
      }

      if (res.ok) {
        if (res.status === 204 || text.trim() === "") {
          return { ok: true, status: res.status, headers: res.headers, response: res, data: undefined };
        }
        try {
          const data: unknown = JSON.parse(text);
          return { ok: true, status: res.status, headers: res.headers, response: res, data };
        } catch {
          return {
            ok: false,
            error: new VoceaAPIError({
              status: res.status,
              code: "invalid_response",
              rawCode: "",
              message: "La respuesta no es JSON",
              product,
              requestId: res.headers.get("x-request-id") ?? undefined,
              body: text.slice(0, 2048),
            }),
            retry: false,
            retryAfterS: null,
            preSend: false,
          };
        }
      }

      const error = buildAPIError({
        status: res.status,
        product,
        text,
        headers: res.headers,
        nowMs: cfg.now(),
      });
      const retryAfterHeader = parseHeaderSeconds(res.headers, cfg.now());
      let retry = false;
      if (res.status === 429) {
        // Con Retry-After el servidor no procesó la petición: se puede repetir cualquier método.
        retry = retryAfterHeader !== null;
      } else if (res.status === 502 || res.status === 503 || res.status === 504) {
        retry = safe && error.rawCode !== "SETTLEMENT_PENDING";
      } else if (res.status === 409 && error.code === "idempotency_in_progress") {
        retry = hasKey && method === "POST";
      }
      return { ok: false, error, retry, retryAfterS: retryAfterHeader, preSend: false };
    } finally {
      clearTimeout(timer);
      if (!keepListener) signal?.removeEventListener("abort", onAbort);
    }
  }
}

function parseHeaderSeconds(headers: Headers, nowMs: number): number | null {
  return parseRetryAfter(headers.get("retry-after"), nowMs);
}
