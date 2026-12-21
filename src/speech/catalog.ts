import type { Pipeline, RequestOptions } from "../core/http.js";
import type { SpeechCountry, SpeechProvider, SpeechRegion } from "./types.js";

export class SpeechProvidersResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  /** Proveedores de voz (`speech:read`). Sus ids son los `providerIds` de `voices.clone`. */
  list(opts?: RequestOptions): Promise<SpeechProvider[]> {
    return this.#http.json("speech", "GET", "/providers", { ...opts });
  }
}

export class SpeechCountriesResource {
  readonly #http: Pipeline;
  constructor(http: Pipeline) {
    this.#http = http;
  }

  list(opts?: RequestOptions): Promise<SpeechCountry[]> {
    return this.#http.json("speech", "GET", "/countries", { ...opts });
  }

  /** Regiones de un país. `404 COUNTRY_NOT_FOUND` si no existe. */
  regions(countryId: string, opts?: RequestOptions): Promise<SpeechRegion[]> {
    return this.#http.json(
      "speech",
      "GET",
      `/countries/${encodeURIComponent(countryId)}/regions`,
      { ...opts },
    );
  }
}
