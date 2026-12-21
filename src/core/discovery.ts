import { VoceaConfigError, VoceaDiscoveryError, VoceaProductUnavailableError } from "./errors.js";

export interface DiscoveryAccount {
  api_base_url: string;
  app_url: string;
}

export interface DiscoveryProduct {
  code: string;
  name: string;
  api_base_url: string;
  app_url: string;
}

/** Documento `GET {accountUrl}/.well-known/vocea.json` (versión 1). */
export interface DiscoveryDocument {
  version: number;
  account: DiscoveryAccount;
  products: DiscoveryProduct[];
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TTL_S = 300;
const MIN_TTL_S = 30;
const MAX_TTL_S = 3600;
const STALE_GRACE_MS = 24 * 3600 * 1000;
const RETRY_AFTER_FAILURE_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** `http://` solo se admite hacia la propia máquina (pruebas). */
export function isLocalHttpUrl(u: URL): boolean {
  return u.protocol === "http:" && LOCAL_HOSTS.has(u.hostname);
}

/**
 * Valida una URL de cuenta: `https://`, o `http://` solo hacia localhost.
 * Devuelve la URL sin la barra final.
 */
export function normalizeAccountUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new VoceaConfigError(`accountUrl no es una URL válida: ${raw}`);
  }
  if (u.protocol !== "https:" && !isLocalHttpUrl(u)) {
    throw new VoceaConfigError(
      "accountUrl debe ser https:// (http:// solo se admite para localhost, 127.0.0.1 o [::1])",
    );
  }
  return raw.replace(/\/+$/, "");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function maxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return DEFAULT_TTL_S;
  const m = /(?:^|[\s,])max-age\s*=\s*"?(\d+)"?/i.exec(cacheControl);
  if (!m) return DEFAULT_TTL_S;
  return Math.min(MAX_TTL_S, Math.max(MIN_TTL_S, Number(m[1])));
}

export interface DiscoveryOptions {
  accountUrl: string;
  fetch: FetchLike;
  userAgent: string;
  now: () => number;
}

/**
 * Descubrimiento con caché en memoria, revalidación por ETag, una sola petición en vuelo
 * y copia caducada utilizable hasta 24 h si la cuenta no responde (§1.4).
 */
export class Discovery {
  readonly #accountUrl: string;
  readonly #fetch: FetchLike;
  readonly #userAgent: string;
  readonly #now: () => number;
  readonly #allowLocalHttp: boolean;

  #doc?: DiscoveryDocument;
  #etag?: string;
  #expiresAt = 0;
  /** Mientras no llegue esta hora, tras una revalidación fallida se sigue con la copia caducada. */
  #retryNotBefore = 0;
  #inflight?: Promise<DiscoveryDocument>;

  constructor(opts: DiscoveryOptions) {
    this.#accountUrl = opts.accountUrl;
    this.#fetch = opts.fetch;
    this.#userAgent = opts.userAgent;
    this.#now = opts.now;
    this.#allowLocalHttp = isLocalHttpUrl(new URL(opts.accountUrl));
  }

  /** El documento vigente (de la caché o pidiéndolo). */
  async get(): Promise<DiscoveryDocument> {
    const now = this.#now();
    if (this.#doc && now < this.#expiresAt) return this.#doc;
    if (this.#doc && now < this.#retryNotBefore && now - this.#expiresAt < STALE_GRACE_MS) {
      return this.#doc;
    }
    return this.#load(false);
  }

  /** Lo pide ya, saltando la caché. Si falla, el error se propaga. */
  async refresh(): Promise<DiscoveryDocument> {
    return this.#load(true);
  }

  /** Base de la API de un producto (`account` incluido). */
  async baseUrl(product: string): Promise<string> {
    const doc = await this.get();
    return this.#baseFrom(doc, product);
  }

  /** Igual que `baseUrl`, pero saltando la caché (tras un fallo previo al envío). */
  async refreshedBaseUrl(product: string): Promise<string> {
    const doc = await this.refresh();
    return this.#baseFrom(doc, product);
  }

  #baseFrom(doc: DiscoveryDocument, product: string): string {
    if (product === "account") return doc.account.api_base_url;
    const found = doc.products.find((p) => p.code === product);
    if (!found) throw new VoceaProductUnavailableError(product, this.#accountUrl);
    return found.api_base_url;
  }

  #load(force: boolean): Promise<DiscoveryDocument> {
    if (this.#inflight) return this.#inflight;
    const p = this.#fetchDocument(force).finally(() => {
      if (this.#inflight === p) this.#inflight = undefined;
    });
    this.#inflight = p;
    return p;
  }

  async #fetchDocument(force: boolean): Promise<DiscoveryDocument> {
    const url = `${this.#accountUrl}/.well-known/vocea.json`;
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "User-Agent": this.#userAgent,
      };
      if (this.#etag && this.#doc) headers["If-None-Match"] = this.#etag;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let res: Response;
      let text = "";
      try {
        res = await this.#fetch(url, { method: "GET", headers, signal: controller.signal });
        if (res.status !== 304) text = await res.text();
      } finally {
        clearTimeout(timer);
      }

      const now = this.#now();
      if (res.status === 304) {
        if (!this.#doc) throw new Error("respuesta 304 sin copia previa");
        this.#expiresAt = now + maxAgeSeconds(res.headers.get("cache-control")) * 1000;
        this.#retryNotBefore = 0;
        return this.#doc;
      }
      if (res.status !== 200) throw new Error(`respuesta HTTP ${res.status}`);

      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error("el documento no es JSON");
      }
      const doc = this.#validate(json);
      this.#doc = doc;
      this.#etag = res.headers.get("etag") ?? undefined;
      this.#expiresAt = now + maxAgeSeconds(res.headers.get("cache-control")) * 1000;
      this.#retryNotBefore = 0;
      return doc;
    } catch (cause) {
      const now = this.#now();
      if (!force && this.#doc && now - this.#expiresAt < STALE_GRACE_MS) {
        this.#retryNotBefore = now + RETRY_AFTER_FAILURE_MS;
        return this.#doc;
      }
      if (cause instanceof VoceaDiscoveryError) throw cause;
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new VoceaDiscoveryError(
        `no se pudo leer el descubrimiento de ${this.#accountUrl}: ${reason}`,
        { cause },
      );
    }
  }

  #acceptsBase(base: string): boolean {
    let u: URL;
    try {
      u = new URL(base);
    } catch {
      return false;
    }
    if (u.protocol === "https:") return true;
    return this.#allowLocalHttp && isLocalHttpUrl(u);
  }

  #validate(json: unknown): DiscoveryDocument {
    if (!isRecord(json)) throw new Error("el documento no es un objeto");
    if (json.version !== 1) {
      throw new VoceaDiscoveryError(
        `no se pudo leer el descubrimiento de ${this.#accountUrl}: versión del descubrimiento no soportada: ${String(json.version)}; actualiza el SDK`,
      );
    }
    const account = json.account;
    if (!isRecord(account) || !this.#absolute(str(account.api_base_url))) {
      throw new Error("account.api_base_url no es una URL absoluta");
    }
    const accountBase = str(account.api_base_url);
    if (!this.#acceptsBase(accountBase)) {
      throw new Error("account.api_base_url debe ser https://");
    }
    if (!Array.isArray(json.products)) throw new Error("products no es una lista");

    const products: DiscoveryProduct[] = [];
    for (const item of json.products as unknown[]) {
      if (!isRecord(item)) continue;
      const code = str(item.code);
      const base = str(item.api_base_url);
      if (!code || !base) continue;
      // Una base que no es https:// (fuera de pruebas locales) equivale a un producto inexistente:
      // la clave no viaja en texto plano.
      if (!this.#acceptsBase(base)) continue;
      products.push({
        ...item,
        code,
        name: str(item.name),
        api_base_url: base.replace(/\/+$/, ""),
        app_url: str(item.app_url),
      });
    }

    return {
      ...json,
      version: 1,
      account: {
        ...account,
        api_base_url: accountBase.replace(/\/+$/, ""),
        app_url: str(account.app_url),
      },
      products,
    };
  }

  #absolute(v: string): boolean {
    if (!v) return false;
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  }
}
