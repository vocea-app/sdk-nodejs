import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByPage } from "../core/pagination.js";
import { resolveUpload, type Upload } from "../core/upload.js";
import type {
  SpeechPageParams,
  SpeechTranscribeResult,
  SpeechTranscription,
  SpeechTranscriptionPage,
} from "./types.js";

export class SpeechSttResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /**
   * Transcribe un audio de hasta 10 MB (`speech:transcribe`). `language` es BCP-47; si no se pasa,
   * el servidor usa `es-ES`. Sin `Idempotency-Key`: no se reintenta tras enviarse.
   */
  transcribe(
    audio: Upload,
    params: { language?: string } = {},
    opts?: RequestOptions,
  ): Promise<SpeechTranscribeResult> {
    const { blob, filename } = resolveUpload(audio, "audio");
    const form = new FormData();
    form.append("audio", blob, filename);
    return this.#http.json("speech", "POST", "/stt/transcribe", {
      ...opts,
      form,
      query: { language: params.language },
    });
  }

  listTranscriptions(
    params: SpeechPageParams = {},
    opts?: RequestOptions,
  ): Promise<SpeechTranscriptionPage> {
    return this.#http.json("speech", "GET", "/stt/transcriptions", {
      ...opts,
      query: { page: params.page, limit: params.limit },
    });
  }

  listTranscriptionsAll(
    params: SpeechPageParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<SpeechTranscription> {
    return paginateByPage<SpeechTranscription>(
      async (page, limit) => {
        const r = await this.listTranscriptions({ page, limit }, opts);
        return { items: r.items, total: r.total, size: r.limit };
      },
      params.limit ?? 100,
      params.page ?? 1,
    );
  }

  async deleteTranscription(id: string, opts?: RequestOptions): Promise<void> {
    await this.#http.json("speech", "DELETE", `/stt/transcriptions/${encodeURIComponent(id)}`, {
      ...opts,
    });
  }
}
