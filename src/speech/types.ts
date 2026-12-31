// Tipos de Speech. El cable mezcla estilos: las respuestas van en camelCase (salvo `providers[]`
// de una voz), el cuerpo de `generate` en snake_case y el de `clone` mezcla ambos. Se conserva tal cual.
import type { Upload } from "../core/upload.js";

export type SpeechEmotion =
  | "neutral"
  | "happy"
  | "sad"
  | "angry"
  | "fearful"
  | "surprised"
  | "disgusted"
  | "whisper";

/**
 * Parámetros avanzados. Cada calidad admite los suyos; uno ajeno da `400 INVALID_ADVANCED_PARAMS`.
 * Usa `standardParams`, `premiumParams` y `studioParams` para construirlos con validación.
 *
 * | calidad             | parámetros                        |
 * |---------------------|-----------------------------------|
 * | standard (Inworld)  | `expressiveness`                  |
 * | premium (Minimax)   | `pitch`, `volume`, `emotion`      |
 * | studio (ElevenLabs) | `stability`, `clarity`, `style`   |
 * | expressive (Fish Audio) | ninguno                       |
 *
 * En `expressive` la emoción se escribe en `text`, entre corchetes: `[emocionado]`, `[susurrando]`.
 */
export interface SpeechAdvancedParams {
  /** standard. 0–100 (50). */
  expressiveness?: number;
  /** premium. Semitonos enteros de −12 a 12 (0). */
  pitch?: number;
  /** premium. 0–100 (50). */
  volume?: number;
  /** premium. `neutral` por omisión. */
  emotion?: SpeechEmotion;
  /** studio. 0–100 (50). */
  stability?: number;
  /** studio. 0–100 (75). */
  clarity?: number;
  /** studio. 0–100 (0). */
  style?: number;
}

export interface SpeechGenerateAudioRequest {
  /** En la calidad `expressive` admite emociones entre corchetes: `[emocionado]`, `[susurrando]`. */
  text: string;
  language_code: string;
  /** Exactamente uno de `voice_id` y `provider_voice_id`. */
  voice_id?: string;
  provider_voice_id?: string;
  tts_model_id?: string;
  /** 0,5–1,5. */
  speed?: number;
  advanced_params?: SpeechAdvancedParams;
  /** Obsoleto; se conserva. */
  voice_setting?: { speakingRate?: number; temperature?: number; emotion?: SpeechEmotion };
}

export interface SpeechAudio {
  id: string;
  voiceId: string | null;
  providerVoiceId: string | null;
  ttsModelId: string;
  textContent: string;
  characterCount: number;
  languageCode: string;
  durationSeconds: number | null;
  generationTimeMs: number | null;
  speakingRate: number | null;
  temperature: number | null;
  emotion: string | null;
  /** URL pública `…/audios/{id}/play.mp3` (sin credencial). */
  audioUrl: string;
  createdAt: string;
  /** Solo al generar. */
  balanceConsumed?: number;
  balanceAfter?: number;
}

export interface SpeechPageParams {
  /** Desde 1. */
  page?: number;
  /** 1..100 (20 por omisión). */
  limit?: number;
}

export interface SpeechAudioPage {
  items: SpeechAudio[];
  total: number;
  page: number;
  limit: number;
}

export interface SpeechTranscribeResult {
  transcript: string;
  characterCount: number;
  balanceConsumed: number;
  durationMs: number | null;
}

export interface SpeechTranscription {
  id: string;
  transcript: string;
  characterCount: number;
  balanceConsumed: number;
  languageCode: string;
  audioSizeBytes: number;
  durationMs: number | null;
  createdAt: string;
  createdByUserId: string;
  organizationId: string;
}

export interface SpeechTranscriptionPage {
  items: SpeechTranscription[];
  total: number;
  page: number;
  limit: number;
}

export interface SpeechVoiceProvider {
  provider_id: string;
  name: string;
  is_enabled: boolean;
  is_cloned: boolean;
  last_used_at: string | null;
  has_sample_preview: boolean;
}

export type SpeechVoiceGender = "male" | "female" | "neutral";
export type SpeechVoiceAgeRange = "young" | "adult" | "senior";

export interface SpeechVoice {
  id: string;
  name: string;
  status: "pending" | "active" | "failed" | (string & {});
  failureReason: string | null;
  cloneAudioDuration: number | null;
  languageCode: string | null;
  countryId: string | null;
  regionId: string | null;
  ageRange: SpeechVoiceAgeRange | null;
  gender: SpeechVoiceGender | null;
  country?: { id: string; name: string; code: string } | null;
  region?: { id: string; name: string } | null;
  isPublicRequest: boolean;
  isPublic: boolean;
  publicRejectReason: string | null;
  timesUsed: number;
  balanceEarnedTotal: number;
  hasSamplePreview: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  providers: SpeechVoiceProvider[];
  isFavorited?: boolean;
  favoritesCount?: number;
  /** Solo al clonar. */
  warnings?: { provider: string; text: string }[];
}

export interface SpeechVoicePage {
  items: SpeechVoice[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export interface SpeechListPublicVoicesParams extends SpeechPageParams {
  countryId?: string;
  regionId?: string;
  ageRange?: SpeechVoiceAgeRange;
}

export interface SpeechExploreParams extends SpeechPageParams {
  languageCode?: string;
  gender?: SpeechVoiceGender;
  providerId?: string;
}

export interface SpeechExploreVoice {
  /** Para `source: "provider"`, el `provider_voice_id` de `audios.generate`. */
  id: string;
  name: string;
  previewUrl: string | null;
  source: "provider" | "user" | (string & {});
  providerName: string | null;
  providerLabel: string | null;
  gender: string | null;
  languageCode: string | null;
  locale: string | null;
  tags: string[];
  ageRange: string | null;
  accent: string | null;
  useCase: string | null;
  description: string | null;
}

export interface SpeechExplorePage {
  items: SpeechExploreVoice[];
  total: number;
  page: number;
  limit: number;
}

export interface SpeechCloneVoiceRequest {
  name: string;
  /** 1..20 archivos de audio o vídeo (10 s–5 min en total). */
  audio_sample: Upload | Upload[];
  /** Al menos uno (ids de `speech.providers.list()`). */
  providerIds: string[];
  sample_text?: string;
  language_code?: string;
}

export interface SpeechUpdateVoiceMetadataRequest {
  countryId?: string;
  regionId?: string;
  ageRange?: SpeechVoiceAgeRange;
  newCountryName?: string;
  newRegionName?: string;
}

export interface SpeechFavoriteResult {
  isFavorited: boolean;
}

export interface SpeechTtsModelListItem {
  id: string;
  name: string;
  description: string | null;
  providerId: string;
  maxCharacters: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  pricePerMillionUsd: number;
}

/** El detalle no trae `providerId` ni `maxCharacters`. */
export interface SpeechTtsModel {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface SpeechLanguage {
  code: string;
  name: string;
}

export interface SpeechTtsConfig {
  full: boolean;
  lite: boolean;
}

export interface SpeechProvider {
  id: string;
  name: "inworld" | "minimax" | "elevenlabs" | "fishaudio" | (string & {});
  label: "Standard" | "Premium" | "Studio" | "Expressive" | (string & {});
  description: string;
}

export interface SpeechCountry {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface SpeechRegion {
  id: string;
  countryId: string;
  name: string;
  isActive: boolean;
}
