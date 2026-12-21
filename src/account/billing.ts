import type { Pipeline, RequestOptions } from "../core/http.js";
import type { AccountCheckout, AccountCreateCheckoutParams, AccountPackage } from "./types.js";

export class AccountBillingResource {
  readonly #http: Pipeline;
  readonly #orgId: (o?: RequestOptions) => Promise<string>;

  constructor(http: Pipeline, organizationId: (o?: RequestOptions) => Promise<string>) {
    this.#http = http;
    this.#orgId = organizationId;
  }

  /** Paquetes de recarga. Ruta pública: la clave se envía igual y la ruta la ignora. */
  async listPackages(opts?: RequestOptions): Promise<AccountPackage[]> {
    const r = await this.#http.json<{ items: AccountPackage[] }>(
      "account",
      "GET",
      "/billing/packages",
      { ...opts },
    );
    return r.items;
  }

  /**
   * Crea una sesión de pago y devuelve la URL de Lemon Squeezy que abre una persona (no cobra).
   * Exige `account:billing.write` y que quien creó la clave siga siendo `owner`.
   */
  async createCheckout(
    params: AccountCreateCheckoutParams,
    opts?: RequestOptions,
  ): Promise<AccountCheckout> {
    const org = encodeURIComponent(params.organizationId ?? (await this.#orgId(opts)));
    const json: Record<string, unknown> = { package_id: params.packageId };
    if (params.successUrl !== undefined) json.success_url = params.successUrl;
    return this.#http.json("account", "POST", `/organizations/${org}/billing/checkout`, {
      ...opts,
      json,
    });
  }
}
