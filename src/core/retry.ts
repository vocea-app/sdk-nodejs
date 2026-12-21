/** Espera máxima (s) de un `Retry-After` para que el SDK reintente. Más allá, se lanza el error. */
export const MAX_RETRY_AFTER_S = 60;

/**
 * Espera entre reintentos sin `Retry-After`: `min(8 s, 0,5 s × 2^n) × aleatorio[0,5, 1,0)`,
 * con `n` = número de reintento (0, 1, …).
 */
export function backoffMs(retryNumber: number, random: () => number): number {
  const base = Math.min(8000, 500 * 2 ** retryNumber);
  return base * (0.5 + random() * 0.5);
}

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

/** Error de una señal abortada: su `reason` si es un `Error`, o un `AbortError` estándar. */
export function abortReason(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  return reason instanceof Error
    ? reason
    : new DOMException("This operation was aborted", "AbortError");
}

/** `setTimeout` que se cancela con la señal del llamador. */
export const defaultSleep: SleepFn = (ms, signal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Un método se puede repetir tras enviarse si es GET, HEAD, PUT o un POST con `Idempotency-Key`. */
export function isSafeToRepeat(method: string, idempotencyKey: string | undefined): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "PUT") return true;
  return m === "POST" && idempotencyKey !== undefined;
}

const PRE_SEND_CODES = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"]);

/** Busca el código de error de red en el error y en su cadena de causas. */
function collectCodes(err: unknown, out: string[], depth = 0): void {
  if (depth > 4 || typeof err !== "object" || err === null) return;
  const e = err as { code?: unknown; cause?: unknown; errors?: unknown };
  if (typeof e.code === "string") out.push(e.code);
  if (e.cause) collectCodes(e.cause, out, depth + 1);
  if (Array.isArray(e.errors)) for (const x of e.errors) collectCodes(x, out, depth + 1);
}

/** ¿El fallo ocurrió antes de enviar nada (DNS o conexión rechazada)? */
export function isPreSendFailure(err: unknown): boolean {
  const codes: string[] = [];
  collectCodes(err, codes);
  return codes.some((c) => PRE_SEND_CODES.has(c));
}
