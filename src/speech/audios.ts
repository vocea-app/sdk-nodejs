import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByPage } from "../core/pagination.js";
import type {
  SpeechAudio,
  SpeechAudioPage,
  SpeechGenerateAudioRequest,
  SpeechPageParams,
} from "./types.js";

const enc = encodeURIComponent;

export class SpeechAudiosResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /**
   * Genera un audio y lo cobra de la billetera de la organización (`speech:generate`).
   * `POST` sin `Idempotency-Key`: tras enviarse, el SDK no lo reintenta ante un timeout o un 5xx.
   */
  generate(req: SpeechGenerateAudioRequest, opts?: RequestOptions): Promise<SpeechAudio> {
    const hasVoice = req.voice_id !== undefined && req.voice_id !== "";
    const hasProviderVoice = req.provider_voice_id !== undefined && req.provider_voice_id !== "";
    if (hasVoice === hasProviderVoice) {
      throw new TypeError("indica exactamente uno de voice_id o provider_voice_id");
    }
    if (req.speed !== undefined && (!(req.speed >= 0.5) || !(req.speed <= 1.5))) {
      throw new TypeError(`speed tiene que estar entre 0.5 y 1.5: ${req.speed}`);
    }
    return this.#http.json("speech", "POST", "/audios/generate", { ...opts, json: req });
  }

  /** Una página de audios (`speech:read`). */
  list(params: SpeechPageParams = {}, opts?: RequestOptions): Promise<SpeechAudioPage> {
    return this.#http.json("speech", "GET", "/audios", {
      ...opts,
      query: { page: params.page, limit: params.limit },
    });
  }

  /** Recorre todas las páginas. */
  listAll(params: SpeechPageParams = {}, opts?: RequestOptions): AsyncIterable<SpeechAudio> {
    return paginateByPage<SpeechAudio>(
      async (page, limit) => {
        const r = await this.list({ page, limit }, opts);
        return { items: r.items, total: r.total, size: r.limit };
      },
      params.limit ?? 100,
      params.page ?? 1,
    );
  }

  get(id: string, opts?: RequestOptions): Promise<SpeechAudio> {
    return this.#http.json("speech", "GET", `/audios/${enc(id)}`, { ...opts });
  }

  /** Descarga el audio (`audio/mpeg`). La `Response` ya está comprobada (`ok`). */
  download(id: string, opts?: RequestOptions): Promise<Response> {
    return this.#http.raw("speech", "GET", `/audios/${enc(id)}/download`, { ...opts });
  }

  /** Borra un audio (`speech:generate`). */
  async delete(id: string, opts?: RequestOptions): Promise<void> {
    await this.#http.json("speech", "DELETE", `/audios/${enc(id)}`, { ...opts });
  }
}
