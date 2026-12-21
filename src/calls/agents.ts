import type { Pipeline, RequestOptions } from "../core/http.js";
import type { CallsAgent, CallsAgentInput } from "./types.js";
import { enc, ws } from "./util.js";

export class CallsAgentsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  async list(workspaceId: string, opts?: RequestOptions): Promise<CallsAgent[]> {
    const r = await this.#http.json<{ agents: CallsAgent[] }>(
      "calls",
      "GET",
      `${ws(workspaceId)}/agents`,
      { ...opts },
    );
    return r.agents;
  }

  get(workspaceId: string, id: string, opts?: RequestOptions): Promise<CallsAgent> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/agents/${enc(id)}`, { ...opts });
  }

  /** Crea un agente (`calls:write`). Devuelve también `prompt` y `sample_variables`. */
  create(workspaceId: string, body: CallsAgentInput, opts?: RequestOptions): Promise<CallsAgent> {
    return this.#http.json("calls", "POST", `${ws(workspaceId)}/agents`, { ...opts, json: body });
  }

  /** Reemplaza un agente (`PUT`): hay que mandar el agente **completo**. */
  replace(
    workspaceId: string,
    id: string,
    body: CallsAgentInput,
    opts?: RequestOptions,
  ): Promise<CallsAgent> {
    return this.#http.json("calls", "PUT", `${ws(workspaceId)}/agents/${enc(id)}`, {
      ...opts,
      json: body,
    });
  }

  /** Borra un agente. `409 agent_in_use` si una campaña lo usa. */
  async delete(workspaceId: string, id: string, opts?: RequestOptions): Promise<void> {
    await this.#http.json("calls", "DELETE", `${ws(workspaceId)}/agents/${enc(id)}`, { ...opts });
  }
}
