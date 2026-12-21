import type { IdempotentRequestOptions, Pipeline, RequestOptions } from "../core/http.js";
import { paginateByOffset } from "../core/pagination.js";
import type {
  CallsCall,
  CallsCallCreated,
  CallsCallCreatedResult,
  CallsCallDetail,
  CallsCallPage,
  CallsCreateCallRequest,
  CallsListCallsParams,
  CallsRecordingLink,
} from "./types.js";
import { enc, idempotencyKeyFor, wasReplayed, ws } from "./util.js";

export class CallsCallsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Una página de llamadas (`calls:read`). */
  list(
    workspaceId: string,
    params: CallsListCallsParams = {},
    opts?: RequestOptions,
  ): Promise<CallsCallPage> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/calls`, {
      ...opts,
      query: { limit: params.limit, offset: params.offset },
    });
  }

  listAll(
    workspaceId: string,
    params: CallsListCallsParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<CallsCall> {
    return paginateByOffset<CallsCall>(async (offset) => {
      const r = await this.list(workspaceId, { limit: params.limit ?? 100, offset }, opts);
      return { items: r.calls, total: r.total };
    }, params.offset ?? 0);
  }

  /** Detalle de una llamada (`calls:read`; el contenido exige además `calls:transcripts.read`). */
  get(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCallDetail> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/calls/${enc(id)}`, { ...opts });
  }

  /**
   * **Llama a una persona de verdad y gasta saldo** (`calls:write`). `authorized: true` es
   * obligatorio y lo pone quien llama, nunca el SDK. Límite: 5/min por persona que creó la clave.
   *
   * Lleva `Idempotency-Key`: si no se pasa una, el SDK genera un UUID v4 y lo reutiliza en
   * los reintentos. `replayed` es `true` si la respuesta es la repetición de una llamada anterior.
   */
  async create(
    workspaceId: string,
    body: CallsCreateCallRequest,
    opts?: IdempotentRequestOptions,
  ): Promise<CallsCallCreatedResult> {
    const idempotencyKey = idempotencyKeyFor(opts);
    const r = await this.#http.jsonFull<CallsCallCreated>(
      "calls",
      "POST",
      `${ws(workspaceId)}/calls`,
      { ...opts, json: body, idempotencyKey },
    );
    return { ...r.data, idempotencyKey, replayed: wasReplayed(r) };
  }

  /** Cancela una llamada o rellamada pendiente (`calls:write`). */
  cancel(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCallCreated> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/calls/${enc(id)}/cancel`, {
      ...opts,
    });
  }

  /**
   * Enlace firmado a la grabación (`calls:recordings.read`), no el audio. No se guarda.
   * Pendiente en la API: hoy una clave recibe `403 forbidden` (la ruta exige el rol `owner`).
   */
  getRecording(
    workspaceId: string,
    id: string,
    params: { download?: boolean } = {},
    opts?: RequestOptions,
  ): Promise<CallsRecordingLink> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/calls/${enc(id)}/recording`, {
      ...opts,
      query: { download: params.download ? "1" : undefined },
    });
  }
}
