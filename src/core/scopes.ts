/** Ámbitos de las claves de API (las claves se crean en la web de la cuenta; esto es solo ayuda). */
export const Scopes = {
  AccountWalletRead: "account:wallet.read",
  AccountBillingWrite: "account:billing.write",
  SpeechRead: "speech:read",
  SpeechGenerate: "speech:generate",
  SpeechTranscribe: "speech:transcribe",
  SpeechVoicesWrite: "speech:voices.write",
  CallsRead: "calls:read",
  CallsWrite: "calls:write",
  CallsRecordingsRead: "calls:recordings.read",
  CallsTranscriptsRead: "calls:transcripts.read",
} as const;

export type Scope = (typeof Scopes)[keyof typeof Scopes];
