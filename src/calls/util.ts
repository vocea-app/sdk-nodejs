import { randomUUID } from "node:crypto";
import type { CallResult, IdempotentRequestOptions } from "../core/http.js";

const enc = encodeURIComponent;

/** `/workspaces/{id}` con el id codificado. */
export function ws(workspaceId: string): string {
  return `/workspaces/${enc(workspaceId)}`;
}

export { enc };

/** Clave de idempotencia del llamador, o un UUID v4 nuevo (el mismo en todos los reintentos). */
export function idempotencyKeyFor(opts: IdempotentRequestOptions | undefined): string {
  return opts?.idempotencyKey ?? randomUUID();
}

export function wasReplayed(r: CallResult<unknown>): boolean {
  return r.headers.get("idempotency-replayed")?.toLowerCase() === "true";
}
