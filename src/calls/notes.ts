import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByCursor } from "../core/pagination.js";
import type { CallsListNotesParams, CallsNote, CallsNotePage } from "./types.js";
import { enc, ws } from "./util.js";

/** Notas de las llamadas. Todas exigen `calls:transcripts.read`. */
export class CallsNotesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  list(
    workspaceId: string,
    params: CallsListNotesParams = {},
    opts?: RequestOptions,
  ): Promise<CallsNotePage> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/notes`, {
      ...opts,
      query: {
        status: params.status,
        reason: params.reason,
        campaign_id: params.campaignId,
        cursor: params.cursor,
        limit: params.limit,
      },
    });
  }

  listAll(
    workspaceId: string,
    params: CallsListNotesParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<CallsNote> {
    return paginateByCursor<CallsNote>(async (cursor) => {
      const r = await this.list(
        workspaceId,
        { ...params, cursor, limit: params.limit ?? 200 },
        opts,
      );
      return { items: r.items, next: r.next_cursor };
    }, params.cursor);
  }

  get(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsNote> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/notes/${enc(id)}`, { ...opts });
  }
}
