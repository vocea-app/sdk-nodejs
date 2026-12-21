import { VoceaClient, type VoceaClientOptions } from "../src/index.js";

export const KEY = `vca_${"ab".repeat(32)}`;
export const ACCOUNT_URL = "https://acc.test";
export const ACCOUNT_BASE = "https://acc.test/api/v1";
export const SPEECH_BASE = "https://speech.test/api/v1";
export const CALLS_BASE = "https://calls.test/api/v1";

export interface Rec {
  url: URL;
  method: string;
  headers: Headers;
  /** Texto del cuerpo si era texto; `FormData` si era multipart. */
  body: string | FormData | null;
  json: () => any;
}

export type Responder = (req: Rec) => Response | undefined | Promise<Response | undefined>;

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  const h = new Headers({ "Content-Type": "application/json", ...headers });
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: h });
}

export function discoveryDoc(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    account: { api_base_url: ACCOUNT_BASE, app_url: ACCOUNT_URL },
    products: [
      { code: "calls", name: "Calls", api_base_url: CALLS_BASE, app_url: "https://calls.test" },
      { code: "speech", name: "Speech", api_base_url: SPEECH_BASE, app_url: "https://speech.test" },
    ],
    ...extra,
  };
}

/** Mundo falso: sirve el descubrimiento y delega el resto en `api`. Registra todo. */
export class World {
  requests: Rec[] = [];
  discovery: Responder = () =>
    jsonResponse(200, discoveryDoc(), { "Cache-Control": "public, max-age=60", ETag: '"abc"' });
  api: Responder = () => undefined;
  clock = { t: 1_700_000_000_000 };
  sleeps: number[] = [];

  get discoveryRequests(): Rec[] {
    return this.requests.filter((r) => r.url.pathname === "/.well-known/vocea.json");
  }

  get apiRequests(): Rec[] {
    return this.requests.filter((r) => r.url.pathname !== "/.well-known/vocea.json");
  }

  readonly fetch = async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const body = (init?.body ?? null) as string | FormData | null;
    const rec: Rec = {
      url,
      method: init?.method ?? "GET",
      headers,
      body,
      json: () => JSON.parse(body as string),
    };
    this.requests.push(rec);
    const handler = url.pathname === "/.well-known/vocea.json" ? this.discovery : this.api;
    const res = await handler(rec);
    return res ?? jsonResponse(404, { error: { code: "not_found", message: "no route" } });
  };

  client(opts: Partial<VoceaClientOptions> = {}): VoceaClient {
    return new VoceaClient({
      apiKey: KEY,
      accountUrl: ACCOUNT_URL,
      fetch: this.fetch as typeof fetch,
      internal: {
        now: () => this.clock.t,
        sleep: async (ms) => {
          this.sleeps.push(ms);
          this.clock.t += ms;
        },
        random: () => 1,
      },
      ...opts,
    });
  }
}

export function errCode(code: string): Error {
  return Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });
}
