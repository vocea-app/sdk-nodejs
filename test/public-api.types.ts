// No es un test de Vitest: es un centinela para `tsc --noEmit`. Si un tipo exportado desaparece
// o cambia de forma, este fichero deja de compilar.
import type { IncomingHttpHeaders } from "node:http";
import {
  verifyWebhook,
  type AccountMe,
  type AccountTransactionPage,
  type AccountWallet,
  type CallsAgentInput,
  type CallsCallCreatedResult,
  type CallsCreateCallRequest,
  type CallsCreateOrdersRequest,
  type CallsCreateOrdersResult,
  type CallsWebhookEvent,
  type DiscoveryDocument,
  type RequestOptions,
  type Scope,
  type SpeechAdvancedParams,
  type SpeechAudio,
  type SpeechGenerateAudioRequest,
  type SpeechVoice,
  type Upload,
  type VoceaClient,
} from "../src/index.js";

// `authorized: true` es obligatorio y literal: un `false` o su ausencia no compilan.
// @ts-expect-error falta authorized
export const sinAutorizar: CallsCreateCallRequest = { agent_id: "a", to: "+57" };
// @ts-expect-error authorized solo admite true
export const autorizadoFalso: CallsCreateCallRequest = { agent_id: "a", to: "+57", authorized: false };

// La declaración de datos es obligatoria en los pedidos.
// @ts-expect-error falta data_declaration
export const sinDeclaracion: CallsCreateOrdersRequest = { orders: [] };

// El agente no admite variable_settings.
export const agenteConVariableSettings: CallsAgentInput = {
  name: "x",
  voice_id: "v",
  // @ts-expect-error variable_settings no existe en el tipo
  variable_settings: {},
};

export async function superficie(
  vocea: VoceaClient,
  headers: IncomingHttpHeaders,
  body: Buffer,
  file: Upload,
  opts: RequestOptions,
): Promise<void> {
  const me: AccountMe = await vocea.account.me(opts);
  const wallet: AccountWallet = await vocea.account.wallet.get({}, opts);
  const page: AccountTransactionPage = await vocea.account.wallet.listTransactions({ pageSize: 5 });
  const req: SpeechGenerateAudioRequest = { text: "x", language_code: "es", voice_id: "v" };
  const advanced: SpeechAdvancedParams = { expressiveness: 1 };
  const audio: SpeechAudio = await vocea.speech.audios.generate({ ...req, advanced_params: advanced });
  const voice: SpeechVoice = await vocea.speech.voices.clone({ name: "n", audio_sample: file, providerIds: ["p"] });
  const res: Response = await vocea.speech.audios.download(audio.id);
  const created: CallsCallCreatedResult = await vocea.calls.calls.create("w", {
    agent_id: "a",
    to: "+57",
    authorized: true,
  });
  const orders: CallsCreateOrdersResult = await vocea.calls.orders.create(
    "w",
    "c",
    { orders: [], data_declaration: { accepted: true, version: "v" } },
    { idempotencyKey: "k" },
  );
  const doc: DiscoveryDocument = await vocea.discovery();
  const event: CallsWebhookEvent = verifyWebhook(body, headers, "whsec_x");
  const scope: Scope = "speech:read";
  for await (const a of vocea.speech.audios.listAll()) void a.audioUrl;
  void [me, wallet, page, voice, res, created, orders, doc, event, scope];
}
