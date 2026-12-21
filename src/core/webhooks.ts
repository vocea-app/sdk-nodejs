import { createHmac, timingSafeEqual } from "node:crypto";
import { VoceaWebhookVerificationError } from "./errors.js";

/** Tipos de evento de Calls (`type` es un `string` abierto: pueden llegar nuevos). */
export type CallsWebhookEventType =
  | "call.started"
  | "call.ended"
  | "call.analysis_ready"
  | "call.recording_ready"
  | "order.updated"
  | "campaign.paused"
  | "campaign.completed"
  | "data.changed"
  | "callback.scheduled"
  | "webhook.test";

export interface CallsWebhookEvent {
  id: string;
  type: CallsWebhookEventType | (string & {});
  created_at: string;
  workspace_id: string;
  data: Record<string, unknown>;
}

export interface VerifyWebhookOptions {
  /** Tolerancia de la marca de tiempo en segundos. Por omisión 300. */
  toleranceSeconds?: number;
  /** Segundos Unix «de ahora» (para pruebas). Por omisión, el reloj del sistema. */
  now?: number;
}

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

function header(headers: HeaderBag, name: string): string | undefined {
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.get(name) ?? undefined;
  }
  const bag = headers as Record<string, string | string[] | undefined>;
  for (const key of Object.keys(bag)) {
    if (key.toLowerCase() === name) {
      const v = bag[key];
      if (Array.isArray(v)) return v.join(",");
      return v;
    }
  }
  return undefined;
}

/**
 * Verifica un webhook de Calls y devuelve el evento. Sin red y sin cliente.
 *
 * `payload` debe ser el cuerpo **crudo** tal como llegó (no el JSON ya decodificado y vuelto a
 * serializar). Lanza `VoceaWebhookVerificationError` si la firma, la marca o las cabeceras no valen.
 */
export function verifyWebhook(
  payload: string | Buffer | Uint8Array,
  headers: HeaderBag,
  secret: string,
  opts: VerifyWebhookOptions = {},
): CallsWebhookEvent {
  const tolerance = opts.toleranceSeconds ?? 300;
  const now = opts.now ?? Math.floor(Date.now() / 1000);

  const timestamp = header(headers, "x-vocea-timestamp");
  if (timestamp === undefined || !/^\d{1,12}$/.test(timestamp.trim())) {
    throw new VoceaWebhookVerificationError(
      "falta la cabecera X-Vocea-Timestamp o no es un entero de segundos Unix",
    );
  }
  const ts = Number(timestamp.trim());
  if (Math.abs(now - ts) > tolerance) {
    throw new VoceaWebhookVerificationError("marca de tiempo fuera de tolerancia");
  }

  const signature = header(headers, "x-vocea-signature");
  if (!signature) {
    throw new VoceaWebhookVerificationError("falta la cabecera X-Vocea-Signature");
  }

  const body = typeof payload === "string" ? Buffer.from(payload, "utf8") : Buffer.from(payload);
  const expected = createHmac("sha256", secret)
    .update(`${timestamp.trim()}.`)
    .update(body)
    .digest();

  let matched = false;
  for (const raw of signature.split(",")) {
    const part = raw.trim();
    const m = /^v1=([0-9a-f]{64})$/.exec(part);
    if (!m) continue;
    const candidate = Buffer.from(m[1], "hex");
    // Misma longitud garantizada por la expresión regular: timingSafeEqual no lanza.
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      matched = true;
    }
  }
  if (!matched) {
    throw new VoceaWebhookVerificationError("la firma no coincide");
  }

  let event: unknown;
  try {
    event = JSON.parse(body.toString("utf8"));
  } catch {
    throw new VoceaWebhookVerificationError("el cuerpo firmado no es JSON válido");
  }
  if (typeof event !== "object" || event === null || Array.isArray(event)) {
    throw new VoceaWebhookVerificationError("el cuerpo firmado no es un objeto JSON");
  }
  return event as CallsWebhookEvent;
}
