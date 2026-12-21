import type { Pipeline, RequestOptions } from "../core/http.js";
import type {
  CallsCallerIds,
  CallsCallSchedule,
  CallsCountry,
  CallsMetrics,
  CallsMetricsParams,
  CallsTemplate,
  CallsVoice,
  CallsWorkspace,
  CallsWorkspaceSummary,
} from "./types.js";
import { ws } from "./util.js";

export class CallsTemplatesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Plantillas de agente (`calls:read`). */
  async list(opts?: RequestOptions): Promise<CallsTemplate[]> {
    const r = await this.#http.json<{ templates: CallsTemplate[] }>("calls", "GET", "/templates", {
      ...opts,
    });
    return r.templates;
  }
}

export class CallsCountriesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Países con su prefijo y su precio por minuto (`calls:read`). */
  async list(opts?: RequestOptions): Promise<CallsCountry[]> {
    const r = await this.#http.json<{ countries: CallsCountry[] }>("calls", "GET", "/countries", {
      ...opts,
    });
    return r.countries;
  }
}

export class CallsWorkspacesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Espacios de trabajo de la organización de la clave (`calls:read`). */
  async list(opts?: RequestOptions): Promise<CallsWorkspaceSummary[]> {
    const r = await this.#http.json<{ workspaces: CallsWorkspaceSummary[] }>(
      "calls",
      "GET",
      "/workspaces",
      { ...opts },
    );
    return r.workspaces;
  }

  get(workspaceId: string, opts?: RequestOptions): Promise<CallsWorkspace> {
    return this.#http.json("calls", "GET", ws(workspaceId), { ...opts });
  }
}

export class CallsVoicesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Voces que puede usar un agente del espacio de trabajo. */
  async list(workspaceId: string, opts?: RequestOptions): Promise<CallsVoice[]> {
    const r = await this.#http.json<{ voices: CallsVoice[] }>(
      "calls",
      "GET",
      `${ws(workspaceId)}/voices`,
      { ...opts },
    );
    return r.voices;
  }
}

export class CallsMetricsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Métricas del espacio de trabajo (30 días UTC por omisión, máx. 366). */
  get(
    workspaceId: string,
    params: CallsMetricsParams = {},
    opts?: RequestOptions,
  ): Promise<CallsMetrics> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/metrics`, {
      ...opts,
      query: { from: params.from, to: params.to, tz: params.tz },
    });
  }
}

export class CallsCallerIdsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  get(workspaceId: string, opts?: RequestOptions): Promise<CallsCallerIds> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/caller-ids`, { ...opts });
  }
}

export class CallsScheduleResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Horario de llamadas del espacio de trabajo y próximas aperturas. */
  get(workspaceId: string, opts?: RequestOptions): Promise<CallsCallSchedule> {
    return this.#http.json("calls", "GET", `${ws(workspaceId)}/call-schedule`, { ...opts });
  }
}

