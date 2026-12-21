import type { SpeechAdvancedParams, SpeechEmotion } from "./types.js";

/** Emociones que acepta la API. Cualquier otra se rechaza. */
export const SPEECH_EMOTIONS: readonly SpeechEmotion[] = [
  "neutral",
  "happy",
  "sad",
  "angry",
  "fearful",
  "surprised",
  "disgusted",
  "whisper",
];

function inRange(name: string, value: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new TypeError(`${name} tiene que ser un entero, no ${String(value)}`);
  }
  if (value < min || value > max) {
    throw new TypeError(`${name} tiene que estar entre ${min} y ${max}: ${value}`);
  }
  return value;
}

/** Parámetros de la calidad `standard` (Inworld): `expressiveness` 0–100 (50). */
export function standardParams(p: { expressiveness?: number } = {}): SpeechAdvancedParams {
  return { expressiveness: inRange("expressiveness", p.expressiveness ?? 50, 0, 100) };
}

/**
 * Parámetros de la calidad `premium` (Minimax). `pitch` es el único que no es 0–100:
 * semitonos enteros de −12 a 12 (0 deja la voz como está).
 */
export function premiumParams(
  p: { pitch?: number; volume?: number; emotion?: SpeechEmotion } = {},
): SpeechAdvancedParams {
  const emotion = p.emotion ?? "neutral";
  if (!SPEECH_EMOTIONS.includes(emotion)) {
    throw new TypeError(`emotion tiene que ser una de ${SPEECH_EMOTIONS.join(", ")}: ${String(emotion)}`);
  }
  return {
    pitch: inRange("pitch", p.pitch ?? 0, -12, 12),
    volume: inRange("volume", p.volume ?? 50, 0, 100),
    emotion,
  };
}

/** Parámetros de la calidad `studio` (ElevenLabs): `stability` (50), `clarity` (75), `style` (0), todos 0–100. */
export function studioParams(
  p: { stability?: number; clarity?: number; style?: number } = {},
): SpeechAdvancedParams {
  return {
    stability: inRange("stability", p.stability ?? 50, 0, 100),
    clarity: inRange("clarity", p.clarity ?? 75, 0, 100),
    style: inRange("style", p.style ?? 0, 0, 100),
  };
}
