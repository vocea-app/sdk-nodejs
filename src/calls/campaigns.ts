import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByCursor } from "../core/pagination.js";
import type {
  CallsCampaign,
  CallsCampaignInput,
  CallsCampaignPage,
  CallsCampaignProgress,
  CallsListCampaignsParams,
} from "./types.js";
import { enc, ws } from "./util.js";

export class CallsCampaignsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  list(
    workspaceId: string,
    params: CallsListCampaignsParams = {},
    opts?: RequestOptions,
  ): Promise<CallsCampaignPage> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/campaigns`, {
      ...opts,
      query: { status: params.status, cursor: params.cursor, limit: params.limit },
    });
  }

  listAll(
    workspaceId: string,
    params: CallsListCampaignsParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<CallsCampaign> {
    return paginateByCursor<CallsCampaign>(async (cursor) => {
      const r = await this.list(
        workspaceId,
        { ...params, cursor, limit: params.limit ?? 200 },
        opts,
      );
      return { items: r.campaigns, next: r.next_cursor };
    }, params.cursor);
  }

  /** Con `progress` y el estado del horario. */
  get(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCampaign> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/campaigns/${enc(id)}`, { ...opts });
  }

  /** Crea una campaña en borrador (`name` y `agent_id` obligatorios). */
  create(workspaceId: string, body: CallsCampaignInput, opts?: RequestOptions): Promise<CallsCampaign> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/campaigns`, { ...opts, json: body });
  }

  /** Cambia solo los campos que se pasan (un cuerpo vacío da `422 empty_patch`). */
  update(
    workspaceId: string,
    id: string,
    body: CallsCampaignInput,
    opts?: RequestOptions,
  ): Promise<CallsCampaign> {
    return this.#http.json("calls", "PATCH", `${ws(workspaceId)}/campaigns/${enc(id)}`, {
      ...opts,
      json: body,
    });
  }

  async delete(workspaceId: string, id: string, opts?: RequestOptions): Promise<void> {
    await this.#http.json("calls", "DELETE", `${ws(workspaceId)}/campaigns/${enc(id)}`, { ...opts });
  }

  /** **Gasta saldo.** `startAt` (RFC 3339, ≤30 días) programa el inicio. */
  start(
    workspaceId: string,
    id: string,
    params: { startAt?: string } = {},
    opts?: RequestOptions,
  ): Promise<CallsCampaign> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/campaigns/${enc(id)}/start`, {
      ...opts,
      json: params.startAt !== undefined ? { start_at: params.startAt } : undefined,
    });
  }

  pause(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCampaign> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/campaigns/${enc(id)}/pause`, {
      ...opts,
    });
  }

  /** **Gasta saldo.** */
  resume(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCampaign> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/campaigns/${enc(id)}/resume`, {
      ...opts,
    });
  }

  cancel(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCampaign> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/campaigns/${enc(id)}/cancel`, {
      ...opts,
    });
  }

  progress(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCampaignProgress> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/campaigns/${enc(id)}/progress`, {
      ...opts,
    });
  }
}
