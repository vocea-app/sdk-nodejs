import type { Pipeline, RequestOptions } from "../core/http.js";
import { paginateByPage } from "../core/pagination.js";
import { resolveUpload } from "../core/upload.js";
import type {
  SpeechCloneVoiceRequest,
  SpeechExploreParams,
  SpeechExploreVoice,
  SpeechExplorePage,
  SpeechFavoriteResult,
  SpeechListPublicVoicesParams,
  SpeechPageParams,
  SpeechUpdateVoiceMetadataRequest,
  SpeechVoice,
  SpeechVoicePage,
} from "./types.js";

const enc = encodeURIComponent;
const MAX_CLONE_SAMPLES = 20;

export class SpeechVoicesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Voces de la organización, favoritas primero (`speech:read`). */
  list(params: SpeechPageParams = {}, opts?: RequestOptions): Promise<SpeechVoicePage> {
    return this.#http.json("speech", "GET", "/voices", {
      ...opts,
      query: { page: params.page, limit: params.limit },
    });
  }

  listAll(params: SpeechPageParams = {}, opts?: RequestOptions): AsyncIterable<SpeechVoice> {
    return paginateByPage<SpeechVoice>(
      async (page, limit) => {
        const r = await this.list({ page, limit }, opts);
        return { items: r.items, total: r.total, size: r.limit };
      },
      params.limit ?? 100,
      params.page ?? 1,
    );
  }

  /** Voces públicas. */
  listPublic(
    params: SpeechListPublicVoicesParams = {},
    opts?: RequestOptions,
  ): Promise<SpeechVoicePage> {
    return this.#http.json("speech", "GET", "/voices/public", {
      ...opts,
      query: {
        page: params.page,
        limit: params.limit,
        countryId: params.countryId,
        regionId: params.regionId,
        ageRange: params.ageRange,
      },
    });
  }

  listPublicAll(
    params: SpeechListPublicVoicesParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<SpeechVoice> {
    return paginateByPage<SpeechVoice>(
      async (page, limit) => {
        const r = await this.listPublic({ ...params, page, limit }, opts);
        return { items: r.items, total: r.total, size: r.limit };
      },
      params.limit ?? 100,
      params.page ?? 1,
    );
  }

  /**
   * Catálogo de voces de los proveedores. El `id` de las que tienen `source: "provider"`
   * es el `provider_voice_id` de `audios.generate`.
   */
  explore(params: SpeechExploreParams = {}, opts?: RequestOptions): Promise<SpeechExplorePage> {
    return this.#http.json("speech", "GET", "/voices/explore", {
      ...opts,
      query: {
        languageCode: params.languageCode,
        gender: params.gender,
        providerId: params.providerId,
        page: params.page,
        limit: params.limit,
      },
    });
  }

  exploreAll(
    params: SpeechExploreParams = {},
    opts?: RequestOptions,
  ): AsyncIterable<SpeechExploreVoice> {
    return paginateByPage<SpeechExploreVoice>(
      async (page, limit) => {
        const r = await this.explore({ ...params, page, limit }, opts);
        return { items: r.items, total: r.total, size: r.limit };
      },
      params.limit ?? 100,
      params.page ?? 1,
    );
  }

  get(id: string, opts?: RequestOptions): Promise<SpeechVoice> {
    return this.#http.json("speech", "GET", `/voices/${enc(id)}`, { ...opts });
  }

  /** Muestra de audio de una voz (binario). La `Response` ya está comprobada (`ok`). */
  sample(
    id: string,
    params: { providerId?: string } = {},
    opts?: RequestOptions,
  ): Promise<Response> {
    return this.#http.raw("speech", "GET", `/voices/${enc(id)}/sample`, {
      ...opts,
      query: { providerId: params.providerId },
    });
  }

  /**
   * Clona una voz (`speech:voices.write`). Clonar es gratis. Sin `Idempotency-Key`:
   * no se reintenta tras enviarse.
   */
  clone(req: SpeechCloneVoiceRequest, opts?: RequestOptions): Promise<SpeechVoice> {
    const samples = Array.isArray(req.audio_sample) ? req.audio_sample : [req.audio_sample];
    if (samples.length < 1 || samples.length > MAX_CLONE_SAMPLES) {
      throw new TypeError(`audio_sample admite de 1 a ${MAX_CLONE_SAMPLES} archivos`);
    }
    if (!Array.isArray(req.providerIds) || req.providerIds.length < 1) {
      throw new TypeError("providerIds necesita al menos un proveedor (ids de speech.providers.list())");
    }
    const form = new FormData();
    form.append("name", req.name);
    samples.forEach((s, i) => {
      const { blob, filename } = resolveUpload(s, `sample-${i + 1}`);
      form.append("audio_sample", blob, filename);
    });
    // Las listas viajan como partes repetidas del multipart.
    for (const id of req.providerIds) form.append("providerIds", id);
    if (req.sample_text !== undefined) form.append("sample_text", req.sample_text);
    if (req.language_code !== undefined) form.append("language_code", req.language_code);
    return this.#http.json("speech", "POST", "/voices/clone", { ...opts, form });
  }

  /** Renombra una voz. Con clave, solo las que creó quien creó la clave. */
  update(id: string, body: { name: string }, opts?: RequestOptions): Promise<SpeechVoice> {
    return this.#http.json("speech", "PATCH", `/voices/${enc(id)}`, {
      ...opts,
      json: { name: body.name },
    });
  }

  updateMetadata(
    id: string,
    body: SpeechUpdateVoiceMetadataRequest,
    opts?: RequestOptions,
  ): Promise<SpeechVoice> {
    return this.#http.json("speech", "PATCH", `/voices/${enc(id)}/metadata`, {
      ...opts,
      json: body,
    });
  }

  /** `{ <provider_id>: activo }`. */
  updateProviders(
    id: string,
    providers: Record<string, boolean>,
    opts?: RequestOptions,
  ): Promise<SpeechVoice> {
    return this.#http.json("speech", "PATCH", `/voices/${enc(id)}/providers`, {
      ...opts,
      json: { providers },
    });
  }

  toggleFavorite(id: string, opts?: RequestOptions): Promise<SpeechFavoriteResult> {
    return this.#http.json("speech", "POST", `/voices/${enc(id)}/favorite`, { ...opts });
  }

  async delete(id: string, opts?: RequestOptions): Promise<void> {
    await this.#http.json("speech", "DELETE", `/voices/${enc(id)}`, { ...opts });
  }
}
