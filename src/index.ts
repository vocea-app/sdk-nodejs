export { VoceaClient, DEFAULT_ACCOUNT_URL } from "./client.js";
export type { VoceaClientOptions } from "./client.js";

export { VERSION } from "./core/version.js";
export { Scopes } from "./core/scopes.js";
export type { Scope } from "./core/scopes.js";

export {
  VoceaError,
  VoceaConfigError,
  VoceaDiscoveryError,
  VoceaProductUnavailableError,
  VoceaConnectionError,
  VoceaTimeoutError,
  VoceaWebhookVerificationError,
  VoceaAPIError,
  BadRequestError,
  AuthenticationError,
  PaymentRequiredError,
  PermissionDeniedError,
  InsufficientScopeError,
  ApiKeyNotAllowedError,
  ProductNotEntitledError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ServerError,
  ServiceUnavailableError,
} from "./core/errors.js";
export type { VoceaAPIErrorInit } from "./core/errors.js";

export type {
  DiscoveryAccount,
  DiscoveryDocument,
  DiscoveryProduct,
} from "./core/discovery.js";
export type {
  GenericRequestOptions,
  IdempotentRequestOptions,
  QueryValue,
  RequestOptions,
} from "./core/http.js";
export type { Upload } from "./core/upload.js";

export { verifyWebhook } from "./core/webhooks.js";
export type {
  CallsWebhookEvent,
  CallsWebhookEventType,
  VerifyWebhookOptions,
} from "./core/webhooks.js";

export { standardParams, premiumParams, studioParams, SPEECH_EMOTIONS } from "./speech/params.js";

export type * from "./account/types.js";
export type * from "./speech/types.js";
export type * from "./calls/types.js";
