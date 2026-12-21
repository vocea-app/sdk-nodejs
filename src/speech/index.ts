import type { Pipeline } from "../core/http.js";
import { SpeechAudiosResource } from "./audios.js";
import { SpeechCountriesResource, SpeechProvidersResource } from "./catalog.js";
import { SpeechModelsResource } from "./models.js";
import { SpeechSttResource } from "./stt.js";
import { SpeechVoicesResource } from "./voices.js";

export class SpeechNamespace {
  readonly audios: SpeechAudiosResource;
  readonly stt: SpeechSttResource;
  readonly voices: SpeechVoicesResource;
  readonly models: SpeechModelsResource;
  readonly providers: SpeechProvidersResource;
  readonly countries: SpeechCountriesResource;

  constructor(http: Pipeline) {
    this.audios = new SpeechAudiosResource(http);
    this.stt = new SpeechSttResource(http);
    this.voices = new SpeechVoicesResource(http);
    this.models = new SpeechModelsResource(http);
    this.providers = new SpeechProvidersResource(http);
    this.countries = new SpeechCountriesResource(http);
  }
}
