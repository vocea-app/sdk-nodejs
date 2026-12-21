import type { Pipeline, RequestOptions } from "../core/http.js";
import type { SpeechLanguage, SpeechTtsConfig, SpeechTtsModel, SpeechTtsModelListItem } from "./types.js";

export class SpeechModelsResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Modelos de TTS. Con clave, el precio es el de la organización. */
  list(opts?: RequestOptions): Promise<SpeechTtsModelListItem[]> {
    return this.#http.json("speech", "GET", "/tts-models", { ...opts });
  }

  get(id: string, opts?: RequestOptions): Promise<SpeechTtsModel> {
    return this.#http.json("speech", "GET", `/tts-models/${encodeURIComponent(id)}`, { ...opts });
  }

  languages(opts?: RequestOptions): Promise<SpeechLanguage[]> {
    return this.#http.json("speech", "GET", "/tts-models/languages", { ...opts });
  }

  liteLanguages(opts?: RequestOptions): Promise<SpeechLanguage[]> {
    return this.#http.json("speech", "GET", "/tts-models/languages/lite", { ...opts });
  }

  config(opts?: RequestOptions): Promise<SpeechTtsConfig> {
    return this.#http.json("speech", "GET", "/tts-models/config", { ...opts });
  }
}
