import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByCursor } from "../core/pagination.js";
import type {
  CallsCallback,
  CallsCallbackCancelReason,
  CallsCallbackPage,
  CallsCreateCallbackRequest,
  CallsListCallbacksParams,
  CallsPendingBySchedule,
} from "./types.js";
import { enc, ws } from "./util.js";

export class CallsCallbacksResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Rellamadas (`calls:read`; `note` exige además `calls:transcripts.read`). */
  list(
    workspaceId: string,
    params: CallsListCallbacksParams = {},
    opts?: RequestOptions,
  ): Promise<CallsCallbackPage> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/callbacks`, {
      ...opts,
      query: {
        from: params.from,
        to: params.to,
        status: params.status,
        purpose: params.purpose,
        campaign_id: params.campaignId,
        created_by: params.createdBy,
        cursor: params.cursor,
        limit: params.limit,
      },
    });
  }

  listAll(
    workspaceId: string,
    params: CallsListCallbacksParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<CallsCallback> {
    return paginateByCursor<CallsCallback>(async (cursor) => {
      const r = await this.list(
        workspaceId,
        { ...params, cursor, limit: params.limit ?? 200 },
        opts,
      );
      return { items: r.items, next: r.next_cursor };
    }, params.cursor);
  }

  get(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsCallback> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/callbacks/${enc(id)}`, { ...opts });
  }

  /** Agenda una rellamada desde una llamada anterior (`calls:write`). */
  create(
    workspaceId: string,
    req: CallsCreateCallbackRequest,
    opts?: RequestOptions,
  ): Promise<CallsCallback> {
    const json: Record<string, unknown> = {
      origin_call_id: req.originCallId,
      local_date: req.localDate,
      local_time: req.localTime,
    };
    if (req.note !== undefined) json.note = req.note;
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/callbacks`, { ...opts, json });
  }

  reschedule(
    workspaceId: string,
    id: string,
    req: { localDate: string; localTime: string },
    opts?: RequestOptions,
  ): Promise<CallsCallback> {
    return this.#http.json("calls", "PATCH", `${ws(workspaceId)}/callbacks/${enc(id)}`, {
      ...opts,
      json: { local_date: req.localDate, local_time: req.localTime },
    });
  }

  cancel(
    workspaceId: string,
    id: string,
    params: { reason?: CallsCallbackCancelReason } = {},
    opts?: RequestOptions,
  ): Promise<CallsCallback> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/callbacks/${enc(id)}/cancel`, {
      ...opts,
      json: params.reason !== undefined ? { reason: params.reason } : undefined,
    });
  }

  pendingBySchedule(workspaceId: string, opts?: RequestOptions): Promise<CallsPendingBySchedule> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/pending-by-schedule`, { ...opts });
  }
}
