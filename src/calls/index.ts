import type { Pipeline, RequestOptions } from "../core/http.js";
import { CallsAgentsResource } from "./agents.js";
import { CallsCallbacksResource } from "./callbacks.js";
import { CallsCallsResource } from "./calls.js";
import { CallsCampaignsResource } from "./campaigns.js";
import { CallsImportsResource } from "./imports.js";
import { CallsNotesResource } from "./notes.js";
import { CallsOrdersResource } from "./orders.js";
import {
  CallsCallerIdsResource,
  CallsCountriesResource,
  CallsMetricsResource,
  CallsScheduleResource,
  CallsTemplatesResource,
  CallsVoicesResource,
  CallsWorkspacesResource,
} from "./reference.js";
import type { CallsDataDeclaration } from "./types.js";

export class CallsNamespace {
  readonly templates: CallsTemplatesResource;
  readonly countries: CallsCountriesResource;
  readonly workspaces: CallsWorkspacesResource;
  readonly agents: CallsAgentsResource;
  readonly voices: CallsVoicesResource;
  readonly metrics: CallsMetricsResource;
  readonly callerIds: CallsCallerIdsResource;
  readonly schedule: CallsScheduleResource;
  readonly calls: CallsCallsResource;
  readonly campaigns: CallsCampaignsResource;
  readonly orders: CallsOrdersResource;
  readonly imports: CallsImportsResource;
  readonly callbacks: CallsCallbacksResource;
  readonly notes: CallsNotesResource;
  readonly #http: Pipeline;

  constructor(http: Pipeline) {
    this.#http = http;
    this.templates = new CallsTemplatesResource(http);
    this.countries = new CallsCountriesResource(http);
    this.workspaces = new CallsWorkspacesResource(http);
    this.agents = new CallsAgentsResource(http);
    this.voices = new CallsVoicesResource(http);
    this.metrics = new CallsMetricsResource(http);
    this.callerIds = new CallsCallerIdsResource(http);
    this.schedule = new CallsScheduleResource(http);
    this.calls = new CallsCallsResource(http);
    this.campaigns = new CallsCampaignsResource(http);
    this.orders = new CallsOrdersResource(http);
    this.imports = new CallsImportsResource(http);
    this.callbacks = new CallsCallbacksResource(http);
    this.notes = new CallsNotesResource(http);
  }

  /** Declaración de datos vigente (cualquier ámbito `calls:*`). Su `version` va en `data_declaration`. */
  dataDeclaration(opts?: RequestOptions): Promise<CallsDataDeclaration> {
    return this.#http.json("calls", "GET", "/data-declaration", { ...opts });
  }
}
