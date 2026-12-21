import type { Pipeline, RequestOptions } from "../core/http.js";
import { resolveUpload } from "../core/upload.js";
import type { CallsCreateImportRequest, CallsImport } from "./types.js";
import { enc, ws } from "./util.js";

export class CallsImportsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /**
   * Importa un CSV de pedidos a una campaña (`calls:write`; `202`, se procesa aparte).
   * `dataDeclaration` es obligatoria y explícita. Sin `Idempotency-Key`: no se reintenta tras enviarse.
   */
  create(
    workspaceId: string,
    campaignId: string,
    req: CallsCreateImportRequest,
    opts?: RequestOptions,
  ): Promise<CallsImport> {
    const { blob, filename } = resolveUpload(req.file, "import.csv");
    const form = new FormData();
    form.append("file", blob, filename);
    if (req.mapping !== undefined) form.append("mapping", JSON.stringify(req.mapping));
    form.append("data_declaration", JSON.stringify(req.dataDeclaration));
    return this.#http.json(
      "calls",
      "POST",
      `${ws(workspaceId)}/campaigns/${enc(campaignId)}/import`,
      { ...opts, form },
    );
  }

  /** Importaciones de la campaña (≤200, 20 por omisión). */
  async list(
    workspaceId: string,
    campaignId: string,
    params: { limit?: number } = {},
    opts?: RequestOptions,
  ): Promise<CallsImport[]> {
    const r = await this.#http.json<{ imports: CallsImport[] }>(
      "calls",
      "GET",
      `${ws(workspaceId)}/campaigns/${enc(campaignId)}/import`,
      { ...opts, query: { limit: params.limit } },
    );
    return r.imports;
  }

  get(
    workspaceId: string,
    campaignId: string,
    batchId: string,
    opts?: RequestOptions,
  ): Promise<CallsImport> {
    return this.#http.json(
      "calls",
      "GET",
      `${ws(workspaceId)}/campaigns/${enc(campaignId)}/import/${enc(batchId)}`,
      { ...opts },
    );
  }
}
