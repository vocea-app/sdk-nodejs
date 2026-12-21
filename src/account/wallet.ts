import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByPage } from "../core/pagination.js";
import type {
  AccountHold,
  AccountListHoldsParams,
  AccountListTransactionsParams,
  AccountOrganizationParams,
  AccountTransaction,
  AccountTransactionPage,
  AccountWallet,
  AccountWalletWorkspace,
} from "./types.js";

export class AccountWalletResource {
  readonly #http: Pipeline;
  readonly #orgId: (o?: RequestOptions) => Promise<string>;

  constructor(http: Pipeline, organizationId: (o?: RequestOptions) => Promise<string>) {
    this.#http = http;
    this.#orgId = organizationId;
  }

  async #org(id: string | undefined, opts?: RequestOptions): Promise<string> {
    return encodeURIComponent(id ?? (await this.#orgId(opts)));
  }

  /** Saldo de la organización (`account:wallet.read`). */
  async get(params: AccountOrganizationParams = {}, opts?: RequestOptions): Promise<AccountWallet> {
    const org = await this.#org(params.organizationId, opts);
    return this.#http.json("account", "GET", `/organizations/${org}/wallet`, { ...opts });
  }

  /** Una página de movimientos, tal como llega (`account:wallet.read`). */
  async listTransactions(
    params: AccountListTransactionsParams = {},
    opts?: RequestOptions,
  ): Promise<AccountTransactionPage> {
    const org = await this.#org(params.organizationId, opts);
    return this.#http.json("account", "GET", `/organizations/${org}/wallet/transactions`, {
      ...opts,
      query: {
        page: params.page,
        page_size: params.pageSize,
        type: params.type,
        product: params.product,
        workspace_id: params.workspaceId,
      },
    });
  }

  /** Recorre todas las páginas de movimientos. */
  listTransactionsAll(
    params: AccountListTransactionsParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<AccountTransaction> {
    return paginateByPage<AccountTransaction>(
      async (page, size) => {
        const r = await this.listTransactions({ ...params, page, pageSize: size }, opts);
        return { items: r.items, total: r.total, size: r.page_size };
      },
      params.pageSize ?? 100,
      params.page ?? 1,
    );
  }

  /** Retenciones de saldo (`active` por omisión). */
  async listHolds(
    params: AccountListHoldsParams = {},
    opts?: RequestOptions,
  ): Promise<AccountHold[]> {
    const org = await this.#org(params.organizationId, opts);
    const r = await this.#http.json<{ items: AccountHold[] }>(
      "account",
      "GET",
      `/organizations/${org}/wallet/holds`,
      { ...opts, query: { status: params.status } },
    );
    return r.items;
  }

  /** Espacios de trabajo que consumen de la billetera. */
  async listWorkspaces(
    params: AccountOrganizationParams = {},
    opts?: RequestOptions,
  ): Promise<AccountWalletWorkspace[]> {
    const org = await this.#org(params.organizationId, opts);
    const r = await this.#http.json<{ items: AccountWalletWorkspace[] }>(
      "account",
      "GET",
      `/organizations/${org}/wallet/workspaces`,
      { ...opts },
    );
    return r.items;
  }
}
