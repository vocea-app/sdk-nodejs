import type { IdempotentRequestOptions, Pipeline, RequestOptions } from "../core/http.js";
import { paginateByCursor } from "../core/pagination.js";
import type {
  CallsCreateOrdersRequest,
  CallsCreateOrdersResult,
  CallsListOrdersParams,
  CallsOrder,
  CallsOrderDetail,
  CallsOrderPage,
} from "./types.js";
import { enc, idempotencyKeyFor, wasReplayed, ws } from "./util.js";

export class CallsOrdersResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /**
   * Envía de 1 a 500 pedidos a una campaña (`calls:write`). `data_declaration` es obligatorio y lo
   * pasa quien responde por los datos: el SDK no lo rellena. No llama a nadie mientras la campaña
   * no esté en marcha.
   *
   * Lleva `Idempotency-Key` (generada si no se pasa, igual en los reintentos). Una repetición
   * devuelve `replayed: true`.
   */
  async create(
    workspaceId: string,
    campaignId: string,
    body: CallsCreateOrdersRequest,
    opts?: IdempotentRequestOptions,
  ): Promise<CallsCreateOrdersResult> {
    const idempotencyKey = idempotencyKeyFor(opts);
    const r = await this.#http.jsonFull<Omit<CallsCreateOrdersResult, "idempotencyKey">>(
      "calls",
      "POST",
      `${ws(workspaceId)}/campaigns/${enc(campaignId)}/orders`,
      { ...opts, json: body, idempotencyKey },
    );
    return { ...r.data, replayed: wasReplayed(r) || r.data.replayed === true, idempotencyKey };
  }

  list(
    workspaceId: string,
    campaignId: string,
    params: CallsListOrdersParams = {},
    opts?: RequestOptions,
  ): Promise<CallsOrderPage> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/campaigns/${enc(campaignId)}/orders`, {
      ...opts,
      query: {
        status: params.status,
        outcome: params.outcome,
        q: params.q,
        cursor: params.cursor,
        limit: params.limit,
      },
    });
  }

  listAll(
    workspaceId: string,
    campaignId: string,
    params: CallsListOrdersParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<CallsOrder> {
    return paginateByCursor<CallsOrder>(async (cursor) => {
      const r = await this.list(
        workspaceId,
        campaignId,
        { ...params, cursor, limit: params.limit ?? 200 },
        opts,
      );
      return { items: r.orders, next: r.next_cursor };
    }, params.cursor);
  }

  /** Detalle de un pedido (`calls:read`; variables y notas exigen además `calls:transcripts.read`). */
  get(
    workspaceId: string,
    campaignId: string,
    orderId: string,
    opts?: RequestOptions,
  ): Promise<CallsOrderDetail> {
    return this.#http.json(
      "calls",
      "GET",
      `${ws(workspaceId)}/campaigns/${enc(campaignId)}/orders/${enc(orderId)}`,
      { ...opts },
    );
  }
}
