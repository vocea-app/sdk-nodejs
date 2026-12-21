/**
 * Errores del SDK. Jerarquía (§6 del diseño):
 *
 * VoceaError
 * ├── VoceaConfigError
 * ├── VoceaDiscoveryError
 * ├── VoceaProductUnavailableError
 * ├── VoceaConnectionError
 * │   └── VoceaTimeoutError
 * ├── VoceaWebhookVerificationError
 * └── VoceaAPIError                 (respuesta HTTP no 2xx)
 *     ├── BadRequestError           400, 422 y demás errores de validación
 *     ├── AuthenticationError       401
 *     ├── PaymentRequiredError      402
 *     ├── PermissionDeniedError     403
 *     │   ├── InsufficientScopeError
 *     │   ├── ApiKeyNotAllowedError
 *     │   └── ProductNotEntitledError
 *     ├── NotFoundError             404
 *     ├── ConflictError             409
 *     ├── RateLimitError            429
 *     └── ServerError               5xx
 *         └── ServiceUnavailableError 503
 *
 * Los argumentos inválidos detectados sin red no son `VoceaError`: son `TypeError`.
 */

export class VoceaError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "VoceaError";
  }
}

/** Opciones inválidas al construir el cliente. No hay red de por medio. */
export class VoceaConfigError extends VoceaError {
  constructor(message: string) {
    super(message);
    this.name = "VoceaConfigError";
  }
}

/** Documento de descubrimiento ilegible, de otra versión, o cuenta inalcanzable sin copia utilizable. */
export class VoceaDiscoveryError extends VoceaError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "VoceaDiscoveryError";
  }
}

/** El descubrimiento es válido pero no publica ese producto. No es un error HTTP. */
export class VoceaProductUnavailableError extends VoceaError {
  readonly product: string;
  constructor(product: string, accountUrl: string) {
    super(
      `el producto «${product}» no está publicado en el descubrimiento de ${accountUrl}`,
    );
    this.name = "VoceaProductUnavailableError";
    this.product = product;
  }
}

/** Fallo de red (DNS, conexión, corte). La causa original va en `cause`. */
export class VoceaConnectionError extends VoceaError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "VoceaConnectionError";
  }
}

export class VoceaTimeoutError extends VoceaConnectionError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "VoceaTimeoutError";
  }
}

/** La firma, la marca de tiempo o las cabeceras de un webhook no son válidas. */
export class VoceaWebhookVerificationError extends VoceaError {
  constructor(message: string) {
    super(message);
    this.name = "VoceaWebhookVerificationError";
  }
}

export interface VoceaAPIErrorInit {
  status: number;
  /** Código normalizado (minúsculas, o derivado del estado si la API no mandó ninguno). */
  code: string;
  /** Código tal cual llegó (`INSUFFICIENT_BALANCE`, `insufficient_scope`, o `""`). */
  rawCode: string;
  message: string;
  field?: string;
  details?: Record<string, unknown>;
  /** `account`, `speech`, `calls` o el code de otro producto. */
  product: string;
  requestId?: string;
  /** Segundos, de `Retry-After` o de `details.retry_after_s`. */
  retryAfter?: number | null;
  /** Cuerpo decodificado (JSON) o texto recortado. */
  body?: unknown;
}

/** Respuesta HTTP que no es 2xx. Todas las clases de estado cuelgan de esta. */
export class VoceaAPIError extends VoceaError {
  readonly status: number;
  readonly code: string;
  readonly rawCode: string;
  readonly field?: string;
  readonly details: Record<string, unknown>;
  readonly product: string;
  readonly requestId?: string;
  readonly retryAfter: number | null;
  readonly body: unknown;

  constructor(init: VoceaAPIErrorInit) {
    super(init.message);
    this.name = "VoceaAPIError";
    this.status = init.status;
    this.code = init.code;
    this.rawCode = init.rawCode;
    this.field = init.field;
    this.details = init.details ?? {};
    this.product = init.product;
    this.requestId = init.requestId;
    this.retryAfter = init.retryAfter ?? null;
    this.body = init.body;
  }

  /** `vocea: <producto> <estado> <código>: <mensaje> [(scope: x)] [request_id=…]`. Nunca lleva la clave. */
  override toString(): string {
    let s = `vocea: ${this.product} ${this.status} ${this.code}: ${this.message}`;
    const scope = (this as { requiredScope?: string }).requiredScope;
    if (scope) s += ` (scope: ${scope})`;
    if (this.requestId) s += ` [request_id=${this.requestId}]`;
    return s;
  }
}

export class BadRequestError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "BadRequestError";
  }
}

export class AuthenticationError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "AuthenticationError";
  }
}

export class PaymentRequiredError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "PaymentRequiredError";
  }
}

export class PermissionDeniedError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "PermissionDeniedError";
  }
}

export class InsufficientScopeError extends PermissionDeniedError {
  /** Ámbito que faltaba (`details.scope`), p. ej. `speech:generate`. */
  readonly requiredScope?: string;
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "InsufficientScopeError";
    const scope = init.details?.scope;
    this.requiredScope = typeof scope === "string" ? scope : undefined;
  }
}

export class ApiKeyNotAllowedError extends PermissionDeniedError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "ApiKeyNotAllowedError";
  }
}

export class ProductNotEntitledError extends PermissionDeniedError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "ProductNotEntitledError";
  }
}

export class NotFoundError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "ConflictError";
  }
}

export class RateLimitError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "RateLimitError";
  }
}

export class ServerError extends VoceaAPIError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "ServerError";
  }
}

export class ServiceUnavailableError extends ServerError {
  constructor(init: VoceaAPIErrorInit) {
    super(init);
    this.name = "ServiceUnavailableError";
  }
}

// ─── Lectura del cuerpo (§6.2) ─────────────────────────────────────────────

/** Mensajes por defecto cuando la API no manda ninguno legible. */
const STATUS_TEXT: Record<number, string> = {
  400: "Petición inválida",
  401: "API key ausente, inválida o revocada",
  402: "Saldo insuficiente",
  403: "Sin permisos sobre este recurso",
  404: "Recurso no encontrado",
  405: "Método no permitido",
  409: "Conflicto con el estado actual del recurso",
  413: "Contenido demasiado grande",
  415: "Tipo de contenido no soportado",
  422: "La petición no se puede procesar",
  429: "Demasiadas peticiones",
  500: "Error interno de la API",
  502: "Puerta de enlace inválida",
  503: "Servicio no disponible",
  504: "La puerta de enlace tardó demasiado",
};

const STATUS_CODE: Record<number, string> = {
  400: "bad_request",
  401: "unauthenticated",
  402: "payment_required",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  413: "payload_too_large",
  415: "unsupported_media_type",
  422: "unprocessable_entity",
  429: "rate_limited",
  500: "internal_error",
  502: "bad_gateway",
  503: "service_unavailable",
  504: "gateway_timeout",
};

const MAX_TEXT_BODY = 2048;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Segundos de un `Retry-After` (entero o fecha HTTP). `null` si no vale. */
export function parseRetryAfter(
  value: string | null | undefined,
  nowMs: number,
): number | null {
  if (value == null) return null;
  const v = value.trim();
  if (v === "") return null;
  if (/^\d+$/.test(v)) return Number(v);
  const when = Date.parse(v);
  if (Number.isNaN(when)) return null;
  return Math.max(0, Math.ceil((when - nowMs) / 1000));
}

export interface ErrorContext {
  status: number;
  product: string;
  /** Texto crudo del cuerpo (puede estar vacío). */
  text: string;
  headers: Headers;
  nowMs: number;
}

/** Construye el error tipado a partir de una respuesta no 2xx. */
export function buildAPIError(ctx: ErrorContext): VoceaAPIError {
  const { status, product, text, headers } = ctx;

  let rawCode = "";
  let message: string | undefined;
  let field: string | undefined;
  let details: Record<string, unknown> | undefined;
  let body: unknown;

  let parsed: unknown;
  let isJson = false;
  if (text.trim() !== "") {
    try {
      parsed = JSON.parse(text);
      isJson = true;
    } catch {
      isJson = false;
    }
  }

  if (isJson && isRecord(parsed)) {
    body = parsed;
    const err = parsed.error;
    if (isRecord(err)) {
      // Cuenta y Calls: {"error": {code, message, field?, details?}}
      if (typeof err.code === "string") rawCode = err.code;
      if (typeof err.message === "string" && err.message) message = err.message;
      if (typeof err.field === "string") field = err.field;
      if (isRecord(err.details)) details = err.details;
    } else {
      // Speech: {statusCode, errorCode?, details?}
      if (typeof parsed.errorCode === "string") rawCode = parsed.errorCode;
      if (isRecord(parsed.details)) details = parsed.details;
      if (typeof parsed.message === "string" && parsed.message) {
        message = parsed.message;
      } else if (
        Array.isArray(parsed.message) &&
        parsed.message.every((m) => typeof m === "string") &&
        parsed.message.length > 0
      ) {
        message = parsed.message.join(", ");
      }
    }
  } else if (isJson) {
    body = parsed;
  } else {
    body = text.length > MAX_TEXT_BODY ? text.slice(0, MAX_TEXT_BODY) : text;
  }

  const code = rawCode
    ? rawCode.toLowerCase()
    : (STATUS_CODE[status] ?? `http_${status}`);

  let retryAfter = parseRetryAfter(headers.get("retry-after"), ctx.nowMs);
  if (retryAfter === null && details && typeof details.retry_after_s === "number") {
    retryAfter = details.retry_after_s;
  }

  const init: VoceaAPIErrorInit = {
    status,
    code,
    rawCode,
    message: message ?? STATUS_TEXT[status] ?? `Error HTTP ${status}`,
    field,
    details,
    product,
    requestId: headers.get("x-request-id") ?? undefined,
    retryAfter,
    body,
  };

  // La clase se elige primero por código y luego por estado.
  if (code === "insufficient_scope") return new InsufficientScopeError(init);
  if (code === "api_key_not_allowed") return new ApiKeyNotAllowedError(init);
  if (code === "product_not_entitled") return new ProductNotEntitledError(init);

  if (status === 400 || status === 422 || status === 405 || status === 413 || status === 415) {
    return new BadRequestError(init);
  }
  if (status === 401) return new AuthenticationError(init);
  if (status === 402) return new PaymentRequiredError(init);
  if (status === 403) return new PermissionDeniedError(init);
  if (status === 404) return new NotFoundError(init);
  if (status === 409) return new ConflictError(init);
  if (status === 429) return new RateLimitError(init);
  if (status === 503) return new ServiceUnavailableError(init);
  if (status >= 500) return new ServerError(init);
  return new VoceaAPIError(init);
}
