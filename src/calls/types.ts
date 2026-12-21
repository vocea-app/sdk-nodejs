// Tipos de Calls (cable en snake_case). Los objetos anidados que el diseño no tipa van como
// mapa libre; el objeto devuelto es el JSON completo, así que todo campo está en él.
import type { Upload } from "../core/upload.js";

export type CallsObject = Record<string, unknown>;

export interface CallsDataDeclaration {
  version: string;
  text: string;
}

export interface CallsTemplate {
  id: string;
  title: string;
}

export interface CallsCountry {
  code: string;
  name: string;
  dial_prefix: string;
  /** Cadena decimal. */
  price_per_min_usd: string;
}

export interface CallsWorkspace {
  id: string;
  name: string;
  status: string;
  active: boolean;
  caller_id: string | null;
  created_at: string;
  country: { code: string; name: string; dial_prefix: string };
  recording_enabled: boolean;
  recording_retention_days: number;
  human_call_max_minutes: number;
}

export interface CallsWorkspaceSummary extends CallsWorkspace {
  agent_count: number;
  call_count: number;
}

export interface CallsCaptureField {
  key: string;
  label: string;
  description: string;
  required: boolean;
}

export interface CallsAnalysisField {
  key: string;
  label: string;
  description: string;
  type: "text" | "bool" | "enum" | (string & {});
  options: string[];
}

export interface CallsAgent {
  id: string;
  name: string;
  voice_id: string;
  backup_voice_id: string | null;
  tools: string[];
  max_duration_s: number;
  speaking_rate: number;
  capture_fields: CallsCaptureField[];
  analysis_fields: CallsAnalysisField[];
  template_id: string | null;
  purpose: string;
  created_at: string;
  updated_at: string;
  /** Solo al crear o reemplazar. */
  prompt?: string;
  sample_variables?: Record<string, string>;
}

export type CallsAgentTool =
  | "confirmar_pedido"
  | "modificar_dato"
  | "cancelar_pedido"
  | "colgar"
  | "transferir_a_asesor";

/**
 * Cuerpo de crear/reemplazar un agente. `replace` es un `PUT`: manda el agente **completo**.
 * No existe `variable_settings`: una clave que lo manda recibe `403 owner_only`.
 */
export interface CallsAgentInput {
  /** 1–120 caracteres. */
  name: string;
  /** ≤20 000 caracteres. */
  prompt?: string;
  voice_id: string;
  backup_voice_id?: string | null;
  tools?: CallsAgentTool[];
  /** ≤50; clave `^[a-z_][a-z0-9_]{0,63}$`, valor ≤2000. */
  sample_variables?: Record<string, string>;
  /** 0 = 300; 10–3600. */
  max_duration_s?: number;
  /** 0 = 1.0; 0.5–1.5. */
  speaking_rate?: number;
  capture_fields?: CallsCaptureField[];
  analysis_fields?: CallsAnalysisField[];
  template_id?: string | null;
}

export interface CallsVoice {
  id: string;
  kind: "own" | "catalog" | "public" | (string & {});
  name: string;
  language?: string;
  gender?: string;
  description?: string;
  legacy_id?: string;
}

export interface CallsMetricsParams {
  /** `YYYY-MM-DD`. Por omisión, 30 días UTC (máx. 366). */
  from?: string;
  to?: string;
  /** Zona IANA. */
  tz?: string;
}

export interface CallsMetrics {
  from: string;
  to: string;
  tz: string;
  totals: CallsObject;
  by_purpose: unknown[];
  by_day: unknown[];
  shortfall_reasons: unknown[];
  changed_data: unknown[];
  captures: unknown[];
  transfers: CallsObject;
}

export interface CallsCallerIds {
  numbers: { id: string; e164: string }[];
  workspace_caller_id: string | null;
  scheduling: CallsObject;
}

export interface CallsCallSchedule {
  schedule: { slots: { days: string[]; from: string; to: string }[] } | null;
  effective_schedule: CallsObject;
  source: string;
  country_code: string;
  country_name: string;
  timezone: string;
  now: string;
  schedule_open_now: boolean;
  next_open_at: string | null;
  next_open_spoken: string | null;
  next_openings: unknown[];
  upcoming_holidays: unknown[];
  country_schedule: CallsObject;
}

export interface CallsCall {
  id: string;
  agent_id: string;
  agent_name: string;
  purpose: string;
  status: string;
  kind: string;
  channel: string;
  end_reason: string | null;
  reason?: string;
  origin?: string;
  origin_technical?: string;
  cancellable: boolean;
  to_masked?: string;
  /** Cadena decimal o `null`. */
  charge: string | null;
  contacted: boolean;
  outcome: string | null;
  outcome_pct: number | null;
  false_interruptions: number;
  turn_count: number;
  capture_count: number;
  capture_filled: number;
  required_missing: number;
  data_changed: number;
  transferred: boolean;
  handoff_seconds: number;
  retry_no?: number;
  next_retry_at?: string | null;
  dial_round?: number;
  duration_s: number | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  has_recording: boolean;
  has_transcript: boolean;
  next_callback?: CallsObject;
  created_by: { user_id: string; email: string };
}

export interface CallsCallPage {
  calls: CallsCall[];
  total: number;
  limit: number;
  offset: number;
}

export interface CallsListCallsParams {
  /** 1..100 (25). */
  limit?: number;
  /** ≥0 (0). */
  offset?: number;
}

export interface CallsCallDetail {
  id: string;
  workspace_id: string;
  country_code: string;
  channel: string;
  agent_id: string;
  agent_name: string;
  status: string;
  kind: string;
  charge: string | null;
  to_masked: string;
  cancellable: boolean;
  template_id: string | null;
  purpose: string;
  contacted: boolean;
  outcome: string | null;
  outcome_pct: number | null;
  end_reason: string | null;
  false_interruptions: number;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  transferred: boolean;
  handoff_seconds: number;
  retry_no: number;
  next_retry_at: string | null;
  dial_round: number;
  voice_preparing: boolean;
  has_recording: boolean;
  has_transcript: boolean;
  recording: { status: "none" | "processing" | "ready" | "deleted" | (string & {}); duration_ms: number | null };
  created_by: { user_id: string; email: string };
  captures: unknown[];
  data: unknown[];
  analysis: CallsObject;
  quality: CallsObject;
  do_not_call: CallsObject;
  human: CallsObject;
  callback: CallsObject | null;
  individual: CallsObject | null;
  // Solo con `calls:transcripts.read`:
  variables?: unknown;
  options?: unknown;
  turns?: unknown[];
  situations?: unknown[];
  transfers?: unknown[];
  notes?: unknown;
}

/**
 * Llamada real a una persona: gasta saldo. `authorized: true` es la confirmación de que la persona
 * autorizó la llamada; el SDK **nunca** la pone por quien llama.
 */
export interface CallsCreateCallRequest {
  agent_id: string;
  /** Se interpreta con el plan de numeración del país del espacio de trabajo. */
  to: string;
  authorized: true;
  /** `null` = automático. */
  from_number_id?: string | null;
  variables?: Record<string, string>;
  /** Hora local de la persona. `null` o ausente = ahora. */
  schedule?: { local_date: string; local_time: string } | null;
}

export interface CallsCallCreated {
  id: string;
  kind: string;
  status: string;
  channel: string;
  agent_name: string;
  to_masked: string;
  end_reason: string | null;
  cancellable: boolean;
  created_at: string;
  retry_no: number;
  next_retry_at: string | null;
  dial_round: number;
  voice_preparing: boolean;
  /** Con `schedule`. */
  scheduled?: true;
  callback?: CallsObject;
}

/** Respuesta de `calls.create`, con lo que el SDK leyó de `Idempotency-Key` e `Idempotency-Replayed`. */
export interface CallsCallCreatedResult extends CallsCallCreated {
  idempotencyKey: string;
  replayed: boolean;
}

export interface CallsRecordingLink {
  url: string;
  expires_at: string;
}

export type CallsCampaignStatus =
  | "draft"
  | "scheduled"
  | "running"
  | "paused"
  | "completed"
  | "cancelled";

export interface CallsCampaign {
  id: string;
  agent_id: string;
  name: string;
  status: CallsCampaignStatus | (string & {});
  window_tz: string;
  /** Días de la semana en que se llama, números 0–6 (0 = domingo; Calls rechaza el domingo). */
  window_days: number[];
  window_start: string;
  window_end: string;
  max_concurrency: number;
  calls_per_minute: number;
  retry_delays_s: number[];
  column_map: CallsObject;
  source: string;
  paused_reason: string | null;
  scheduled_for: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
  schedule: CallsObject | null;
  /** Solo en `get`. */
  progress?: CallsObject;
}

export interface CallsCampaignPage {
  campaigns: CallsCampaign[];
  next_cursor: string | null;
}

export interface CallsListCampaignsParams {
  status?: CallsCampaignStatus;
  cursor?: string;
  /** ≤200 (50). */
  limit?: number;
}

export interface CallsCampaignInput {
  /** ≤120. */
  name?: string;
  agent_id?: string;
  window_tz?: string;
  /** 1–6 días de la semana, números 0–6 con 0 = domingo. Calls rechaza el domingo (`sunday_not_allowed`). */
  window_days?: number[];
  /** `HH:MM` (09:00). */
  window_start?: string;
  /** `HH:MM` (20:00). */
  window_end?: string;
  /** 1–50 (3). */
  max_concurrency?: number;
  /** 1–300 (10). */
  calls_per_minute?: number;
  /** ≤2 elementos. */
  retry_delays_s?: number[];
  source?: "csv" | "api" | "sheet" | "connector";
  /** Ausente = conservar; `null` = heredar; objeto = reemplazar. */
  schedule?: CallsObject | null;
}

export interface CallsCampaignProgress {
  orders: { total: number; by_status: CallsObject };
  outcomes: CallsObject;
  calls: CallsObject;
}

export interface CallsOrderInput {
  /** ≤128, obligatorio. */
  external_id: string;
  phone: string;
  variables?: Record<string, string>;
}

/**
 * `data_declaration` es obligatorio y explícito (nunca lo rellena el SDK): la versión vigente
 * sale de `calls.dataDeclaration()` y `accepted: true` la pone quien responde por los datos.
 */
export interface CallsCreateOrdersRequest {
  /** 1–500 pedidos por lote, cuerpo ≤4 MiB. */
  orders: CallsOrderInput[];
  data_declaration: { accepted: true; version: string };
}

export interface CallsCreateOrdersResult {
  results: {
    external_id: string;
    order_id?: string;
    result: "created" | "duplicate" | "corrected" | "invalid_phone" | "suppressed" | (string & {});
    status: string;
    reason?: string;
  }[];
  summary: {
    created: number;
    duplicate: number;
    corrected: number;
    invalid_phone: number;
    suppressed: number;
  };
  replayed: boolean;
  idempotencyKey: string;
}

export interface CallsOrder {
  id: string;
  external_id: string;
  phone_masked: string;
  status: string;
  status_reason: string | null;
  attempts_done: number;
  next_attempt_at: string | null;
  result_outcome: string | null;
  last_call_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CallsOrderPage {
  orders: CallsOrder[];
  next_cursor: string | null;
}

export interface CallsListOrdersParams {
  status?: string;
  outcome?: string;
  q?: string;
  cursor?: string;
  /** ≤200 (50). */
  limit?: number;
}

export interface CallsOrderDetail extends CallsOrder {
  tech_retries: number;
  max_attempts: number;
  attempts_made: number;
  attempts_exhausted: boolean;
  campaign_id: string;
  import_batch_id: string | null;
  attempts: unknown[];
  callback: CallsObject | null;
  // Solo con `calls:transcripts.read`:
  variables?: unknown;
  notes?: unknown;
}

/** Nombre de campo → cabecera del CSV. */
export interface CallsImportMapping {
  phone: string;
  external_id?: string;
  variables?: Record<string, string>;
}

export interface CallsCreateImportRequest {
  /** CSV de hasta 5 MiB y 50 000 filas. */
  file: Upload;
  mapping?: CallsImportMapping;
  /** Obligatoria y explícita (ver `CallsCreateOrdersRequest`). */
  dataDeclaration: { accepted: true; version: string };
}

export interface CallsImport {
  id: string;
  campaign_id: string;
  status: "queued" | "processing" | "done" | "failed" | (string & {});
  file_name: string;
  size_bytes: number;
  mapping: CallsObject | null;
  total_rows: number;
  created_rows: number;
  duplicate_rows: number;
  invalid_phone_rows: number;
  suppressed_rows: number;
  rejected_rows: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  data_declared_at: string | null;
  data_declaration_version: string | null;
}

export interface CallsCallback {
  id: string;
  phone_masked: string;
  scheduled_at: string;
  local: string;
  local_date: string;
  local_time: string;
  spoken: string;
  timezone: string;
  timezone_certain: boolean;
  zone_name: string;
  status: string;
  status_reason: string | null;
  seq: number;
  created_by: string;
  purpose: string;
  attempts_done: number;
  max_retries: number;
  technical: boolean;
  agent_name: string;
  origin_call_id: string | null;
  dialed_call_id: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  order_id: string | null;
  order_ref: string | null;
  created_at: string;
  updated_at: string;
  can_reschedule: boolean;
  can_cancel: boolean;
  waiting_reason: string | null;
  next_open_at: string | null;
  next_open_spoken: string | null;
  /** Solo con `calls:transcripts.read`. */
  note?: string;
}

export interface CallsCallbackPage {
  items: CallsCallback[];
  next_cursor: string | null;
  technical_hold: unknown;
}

export interface CallsListCallbacksParams {
  from?: string;
  to?: string;
  /** Uno o varios; se envían separados por comas. */
  status?: string | string[];
  purpose?: string;
  campaignId?: string;
  createdBy?: string;
  cursor?: string;
  /** ≤200 (50). */
  limit?: number;
}

export interface CallsCreateCallbackRequest {
  originCallId: string;
  /** `YYYY-MM-DD`, hora local de la persona. */
  localDate: string;
  /** `HH:MM`. */
  localTime: string;
  /** El servidor la sanea y la corta a 200 caracteres. */
  note?: string;
}

export type CallsCallbackCancelReason = "handled" | "person_declined" | "wrong_number" | "other";

export interface CallsPendingBySchedule {
  now: string;
  timezone: string;
  total: number;
  groups: unknown[];
}

export type CallsNoteStatus = "pending" | "resolved" | "dismissed";

export interface CallsNote {
  id: string;
  call_id: string;
  reason: string;
  stops_retries: boolean;
  note: string;
  flagged: boolean;
  alt_phone: string | null;
  phone_masked: string;
  status: CallsNoteStatus | (string & {});
  created_by: string;
  resolved_at: string | null;
  resolved_by_role: string | null;
  resolution_comment: string | null;
  agent_name: string;
  campaign_id: string | null;
  campaign_name: string | null;
  order_id: string | null;
  order_ref: string | null;
  created_at: string;
  updated_at: string;
  can_close: boolean;
  informational: boolean;
}

export interface CallsNotePage {
  items: CallsNote[];
  next_cursor: string | null;
  pending_count: number;
}

export interface CallsListNotesParams {
  status?: CallsNoteStatus;
  reason?: string;
  campaignId?: string;
  cursor?: string;
  /** ≤200 (50). */
  limit?: number;
}
