import { VoceaError } from "../core/errors.js";
import type { Pipeline, RequestOptions } from "../core/http.js";
import { AccountBillingResource } from "./billing.js";
import type { AccountMe } from "./types.js";
import { AccountWalletResource } from "./wallet.js";

export class AccountNamespace {
  readonly wallet: AccountWalletResource;
  readonly billing: AccountBillingResource;
  readonly #http: Pipeline;
  #orgId?: string;

  constructor(http: Pipeline) {
    this.#http = http;
    const orgId = (o?: RequestOptions) => this.organizationId(o);
    this.wallet = new AccountWalletResource(http, orgId);
    this.billing = new AccountBillingResource(http, orgId);
  }

  /** Quién es la clave: su creador y su organización (cualquier clave). */
  me(opts?: RequestOptions): Promise<AccountMe> {
    return this.#http.json("account", "GET", "/me", { ...opts });
  }

  /**
   * Id de la organización de la clave (`active_organization_id` de `GET /me`).
   * Se guarda tras la primera lectura correcta: una clave nunca cambia de organización.
   */
  async organizationId(opts?: RequestOptions): Promise<string> {
    if (this.#orgId) return this.#orgId;
    const me = await this.me(opts);
    if (!me.active_organization_id) {
      throw new VoceaError("la clave no tiene una organización activa");
    }
    this.#orgId = me.active_organization_id;
    return this.#orgId;
  }
}
