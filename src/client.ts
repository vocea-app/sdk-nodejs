import { AccountNamespace } from "./account/index.js";
import { CallsNamespace } from "./calls/index.js";
import {
  Discovery,
  normalizeAccountUrl,
  type DiscoveryDocument,
  type DiscoveryProduct,
  type FetchLike,
} from "./core/discovery.js";
import { VoceaConfigError } from "./core/errors.js";
import { Pipeline, type GenericRequestOptions } from "./core/http.js";
import { defaultSleep, type SleepFn } from "./core/retry.js";
import { VERSION } from "./core/version.js";
import { verifyWebhook } from "./core/webhooks.js";
import { SpeechNamespace } from "./speech/index.js";

export const DEFAULT_ACCOUNT_URL = "https://account.vocea.app";

export interface VoceaClientOptions {
  /** Clave de API de organización (`vca_…`). Por omisión, `VOCEA_API_KEY`. */
  apiKey?: string;
  /** Por omisión, `VOCEA_ACCOUNT_URL` o `https://account.vocea.app`. */
  accountUrl?: string;
  /** Plazo por petición en milisegundos (120 000 por omisión). */
  timeoutMs?: number;
  /** Reintentos por petición (2 por omisión; 0 los desactiva). */
  maxRetries?: number;
  /** Texto libre que se añade al User-Agent. */
  appInfo?: string;
  /** `fetch` propio (pruebas, proxies). */
  fetch?: typeof fetch;
  /** @internal Relojes y azar inyectables para las pruebas. */
  internal?: {
    now?: () => number;
    sleep?: SleepFn;
    random?: () => number;
  };
}

function maskKey(key: string): string {
  return `${key.slice(0, 12)}…`;
}

/**
 * Cliente de Vocea: una clave de API de organización, tres espacios de nombres
 * (`account`, `speech`, `calls`) y una puerta genérica (`request`).
 *
 * Construirlo no hace red: el descubrimiento se pide en la primera llamada a un producto.
 */
export class VoceaClient {
  readonly account: AccountNamespace;
  readonly speech: SpeechNamespace;
  readonly calls: CallsNamespace;
  /** Verificación de webhooks de Calls (sin red). Igual que `verifyWebhook`. */
  readonly webhooks: { verify: typeof verifyWebhook };

  readonly #accountUrl: string;
  readonly #maskedKey: string;
  readonly #discovery: Discovery;
  readonly #http: Pipeline;

  constructor(options: VoceaClientOptions = {}) {
    const apiKey = (options.apiKey ?? process.env.VOCEA_API_KEY ?? "").trim();
    if (!apiKey) {
      throw new VoceaConfigError(
        "falta la clave de API: pásala como apiKey o define VOCEA_API_KEY",
      );
    }
    if (!apiKey.startsWith("vca_")) {
      throw new VoceaConfigError("la credencial no es una clave de API de Vocea (debe empezar por vca_)");
    }

    const accountUrl = normalizeAccountUrl(
      options.accountUrl || process.env.VOCEA_ACCOUNT_URL || DEFAULT_ACCOUNT_URL,
    );

    const timeoutMs = options.timeoutMs ?? 120_000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new VoceaConfigError("timeoutMs debe ser un número positivo");
    }
    const maxRetries = options.maxRetries ?? 2;
    if (!Number.isInteger(maxRetries) || maxRetries < 0) {
      throw new VoceaConfigError("maxRetries debe ser un entero mayor o igual que 0");
    }

    const userAgent =
      `vocea-sdk-node/${VERSION} node/${process.versions.node}` +
      (options.appInfo ? ` ${options.appInfo}` : "");

    // `fetch` global resuelto en cada llamada, para que se pueda sustituir después de construir.
    const doFetch: FetchLike = options.fetch
      ? (input, init) => options.fetch!(input, init)
      : (input, init) => globalThis.fetch(input, init);
    const now = options.internal?.now ?? Date.now;

    this.#accountUrl = accountUrl;
    this.#maskedKey = maskKey(apiKey);
    this.#discovery = new Discovery({ accountUrl, fetch: doFetch, userAgent, now });
    this.#http = new Pipeline({
      apiKey,
      timeoutMs,
      maxRetries,
      userAgent,
      fetch: doFetch,
      discovery: this.#discovery,
      sleep: options.internal?.sleep ?? defaultSleep,
      random: options.internal?.random ?? Math.random,
      now,
    });

    this.account = new AccountNamespace(this.#http);
    this.speech = new SpeechNamespace(this.#http);
    this.calls = new CallsNamespace(this.#http);
    this.webhooks = { verify: verifyWebhook };
  }

  /** El documento de descubrimiento vigente (de la caché o pidiéndolo). */
  discovery(): Promise<DiscoveryDocument> {
    return this.#discovery.get();
  }

  /** Lo pide ya, saltando la caché. */
  refreshDiscovery(): Promise<DiscoveryDocument> {
    return this.#discovery.refresh();
  }

  /** Productos publicados por el descubrimiento. */
  async products(): Promise<DiscoveryProduct[]> {
    return (await this.#discovery.get()).products;
  }

  /**
   * Puerta genérica: llega a cualquier producto que publique el descubrimiento
   * (`"account"` apunta a la base de la cuenta), con la misma autenticación, reintentos y errores.
   * `path` es relativo a la base y empieza por `/`. Devuelve el JSON decodificado (`undefined` en 204).
   */
  request<T = unknown>(
    product: string,
    method: string,
    path: string,
    opts: GenericRequestOptions = {},
  ): Promise<T> {
    return this.#http.json<T>(product, method, path, opts);
  }

  toString(): string {
    return `VoceaClient(apiKey=${this.#maskedKey}, accountUrl=${this.#accountUrl})`;
  }

  toJSON(): { apiKey: string; accountUrl: string } {
    return { apiKey: this.#maskedKey, accountUrl: this.#accountUrl };
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return this.toString();
  }
}
