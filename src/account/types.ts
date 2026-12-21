// Tipos de la cuenta (cable en snake_case). Importes como cadena decimal, tal como los manda la API.

export interface AccountOrganizationRef {
  id: string;
  name: string;
  role: "owner" | "admin" | "billing" | "member" | (string & {});
  entitlements: string[];
}

export interface AccountMe {
  id: string;
  email: string;
  full_name: string;
  /** Con clave de API siempre `user`. */
  role: string;
  preferred_language: string;
  preferred_theme: "light" | "dark" | null;
  email_verified: boolean;
  /** Con clave: solo la organización de la clave. */
  organizations: AccountOrganizationRef[];
  /** `false` con clave. */
  needs_organization: boolean;
  active_organization_id: string | null;
  affiliate_code: string | null;
  created_at: string;
  terms: {
    accepted_version: string | null;
    accepted_at: string | null;
    current_version: string;
    acceptance_required: boolean;
  };
}

export interface AccountWallet {
  organization_id: string;
  /** Cadena decimal; puede ser negativa. */
  available_usd: string;
  held_usd: string;
  currency: "USD" | (string & {});
  status: "ok" | "low" | "empty" | (string & {});
  active_holds: number;
  next_poll_at: string | null;
}

export type AccountTransactionType =
  | "purchase"
  | "refund"
  | "consumption"
  | "product_credit"
  | "welcome_bonus"
  | "referral_commission"
  | "referral_commission_reversal"
  | "manual_adjustment"
  | (string & {});

export interface AccountTransaction {
  id: string;
  type: AccountTransactionType;
  /** Cadena decimal con signo. */
  amount_usd: string;
  balance_after_usd: string;
  product: string;
  description_key: string;
  description_params: Record<string, unknown> | null;
  reference_type: string | null;
  reference_id: string | null;
  actor_type: string;
  actor_user_id: string | null;
  actor_name: string | null;
  workspace_id: string | null;
  workspace_name: string | null;
  created_at: string;
}

export interface AccountTransactionPage {
  items: AccountTransaction[];
  page: number;
  page_size: number;
  total: number;
}

export type AccountHoldStatus = "active" | "settled" | "released" | "expired" | (string & {});

export interface AccountHold {
  id: string;
  product: string;
  amount_usd: string;
  status: AccountHoldStatus;
  reference_type: string | null;
  expires_at: string;
  created_at: string;
}

export interface AccountWalletWorkspace {
  product: string;
  workspace_id: string;
  name: string | null;
}

export interface AccountPackage {
  id: string;
  name: string;
  /** Cadena con dos decimales. */
  price_usd: string;
}

export interface AccountCheckout {
  checkout_id: string;
  /** URL de pago que abre una persona. */
  checkout_url: string;
}

export interface AccountListTransactionsParams {
  /** Por omisión, la organización de la clave. */
  organizationId?: string;
  page?: number;
  /** 1..100 (20 por omisión en el servidor). */
  pageSize?: number;
  type?: AccountTransactionType;
  /** Código de producto (`account`, `speech`, `calls`…). */
  product?: string;
  workspaceId?: string;
}

export interface AccountOrganizationParams {
  /** Por omisión, la organización de la clave. */
  organizationId?: string;
}

export interface AccountListHoldsParams extends AccountOrganizationParams {
  /** `active` por omisión del servidor. */
  status?: AccountHoldStatus;
}

export interface AccountCreateCheckoutParams extends AccountOrganizationParams {
  packageId: string;
  /** Debe tener un origen permitido por la cuenta; si no, `422 success_url_not_allowed`. */
  successUrl?: string;
}
