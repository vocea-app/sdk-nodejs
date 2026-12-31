import { describe, expect, it } from "vitest";
import { premiumParams, standardParams, studioParams } from "../src/index.js";
import { jsonResponse, SPEECH_BASE, World, type Rec } from "./helpers.js";

/** Cliente cuyo único endpoint devuelve `body` y deja la petición en `last()`. */
function one(status: number, body: unknown, headers: Record<string, string> = {}) {
  const w = new World();
  w.api = () => jsonResponse(status, body, headers);
  return { w, c: w.client(), last: (): Rec => w.apiRequests.at(-1)! };
}

describe("speech.audios", () => {
  const GEN = { text: "Hola.", language_code: "es-ES", voice_id: "v1" };

  it("generate: POST /audios/generate con el cuerpo tal cual", async () => {
    const { c, last } = one(201, { id: "a1", balanceConsumed: 0.001, balanceAfter: 9 });
    const body = { ...GEN, speed: 1.2, advanced_params: standardParams({ expressiveness: 70 }) };
    const a = await c.speech.audios.generate(body);
    expect(a.balanceConsumed).toBe(0.001);
    expect(last().method).toBe("POST");
    expect(last().url.href).toBe(`${SPEECH_BASE}/audios/generate`);
    expect(last().json()).toEqual(body);
    expect(last().headers.get("idempotency-key")).toBeNull();
  });

  it("generate: exactamente uno de voice_id y provider_voice_id, speed 0,5..1,5, sin red", () => {
    const { c, w } = one(201, {});
    expect(() => c.speech.audios.generate({ text: "x", language_code: "es" })).toThrow(TypeError);
    expect(() =>
      c.speech.audios.generate({ ...GEN, provider_voice_id: "p" }),
    ).toThrow(/exactamente uno/);
    expect(() => c.speech.audios.generate({ ...GEN, speed: 2 })).toThrow(/speed/);
    expect(() => c.speech.audios.generate({ ...GEN, speed: 0.4 })).toThrow(/speed/);
    expect(w.requests).toHaveLength(0);
    // provider_voice_id solo es válido.
    expect(() =>
      c.speech.audios.generate({ text: "x", language_code: "es", provider_voice_id: "p" }),
    ).not.toThrow();
  });

  it("list/get/delete: método, ruta y query", async () => {
    const { c, last, w } = one(200, { items: [], total: 0, page: 1, limit: 5 });
    await c.speech.audios.list({ page: 2, limit: 5 });
    expect(last().url.search).toBe("?page=2&limit=5");
    await c.speech.audios.list();
    expect(last().url.search).toBe("");
    await c.speech.audios.get("a/1");
    expect(last().url.pathname).toBe("/api/v1/audios/a%2F1");
    w.api = () => jsonResponse(204, null);
    expect(await c.speech.audios.delete("a1")).toBeUndefined();
    expect(last().method).toBe("DELETE");
  });

  it("download devuelve la Response de audio sin tocar el cuerpo", async () => {
    const w = new World();
    w.api = () =>
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
    const res = await w.client().speech.audios.download("a1");
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(w.apiRequests[0]!.url.pathname).toBe("/api/v1/audios/a1/download");
    expect(w.apiRequests[0]!.headers.get("accept")).toBeNull();
  });

  it("download: un error JSON se convierte igual que cualquier otro", async () => {
    const w = new World();
    w.api = () => jsonResponse(404, { statusCode: 404, errorCode: "AUDIO_NOT_FOUND" });
    await expect(w.client().speech.audios.download("a1")).rejects.toMatchObject({
      name: "NotFoundError",
      code: "audio_not_found",
    });
  });
});

describe("speech.stt", () => {
  it("transcribe: multipart con la parte audio y language en la query", async () => {
    const { c, last } = one(201, { transcript: "hola", characterCount: 4, balanceConsumed: 0.1, durationMs: 900 });
    const r = await c.speech.stt.transcribe(Buffer.from([1, 2, 3]), { language: "es-CO" });
    expect(r.transcript).toBe("hola");
    expect(last().url.search).toBe("?language=es-CO");
    expect(last().headers.get("content-type")).toBeNull(); // lo pone la biblioteca con el boundary
    const form = last().body as FormData;
    const audio = form.get("audio") as File;
    expect(audio.name).toBe("audio");
    expect(audio.size).toBe(3);
  });

  it("transcribe: sin language no se envía; respeta nombre y tipo de un Upload con datos", async () => {
    const { c, last } = one(201, {});
    await c.speech.stt.transcribe({ data: new Uint8Array([9]), filename: "a.webm", contentType: "audio/webm" });
    expect(last().url.search).toBe("");
    const f = (last().body as FormData).get("audio") as File;
    expect(f.name).toBe("a.webm");
    expect(f.type).toBe("audio/webm");
  });

  it("listTranscriptions / deleteTranscription", async () => {
    const { c, last, w } = one(200, { items: [], total: 0, page: 1, limit: 20 });
    await c.speech.stt.listTranscriptions({ limit: 3 });
    expect(last().url.href).toBe(`${SPEECH_BASE}/stt/transcriptions?limit=3`);
    w.api = () => jsonResponse(204, null);
    await c.speech.stt.deleteTranscription("t1");
    expect(last().method).toBe("DELETE");
    expect(last().url.pathname).toBe("/api/v1/stt/transcriptions/t1");
  });
});

describe("speech.voices", () => {
  it("list, listPublic y explore con sus filtros en el cable", async () => {
    const { c, last } = one(200, { items: [], total: 0, page: 1, limit: 5 });
    await c.speech.voices.list({ limit: 5 });
    expect(last().url.href).toBe(`${SPEECH_BASE}/voices?limit=5`);
    await c.speech.voices.listPublic({ page: 1, countryId: "c", regionId: "r", ageRange: "adult" });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      page: "1",
      countryId: "c",
      regionId: "r",
      ageRange: "adult",
    });
    expect(last().url.pathname).toBe("/api/v1/voices/public");
    await c.speech.voices.explore({ languageCode: "es", gender: "female", providerId: "p", limit: 5 });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      languageCode: "es",
      gender: "female",
      providerId: "p",
      limit: "5",
    });
  });

  it("get / sample (binario con providerId) / toggleFavorite / delete", async () => {
    const { c, last, w } = one(200, { id: "v1" });
    expect((await c.speech.voices.get("v1")).id).toBe("v1");
    w.api = () => new Response(new Uint8Array([7]), { headers: { "Content-Type": "audio/mpeg" } });
    const res = await c.speech.voices.sample("v1", { providerId: "p1" });
    expect(res.ok).toBe(true);
    expect(last().url.href).toBe(`${SPEECH_BASE}/voices/v1/sample?providerId=p1`);
    w.api = () => jsonResponse(201, { isFavorited: true });
    expect(await c.speech.voices.toggleFavorite("v1")).toEqual({ isFavorited: true });
    expect(last().method).toBe("POST");
    expect(last().body).toBeNull();
    expect(last().headers.get("content-type")).toBeNull();
    w.api = () => jsonResponse(204, null);
    await c.speech.voices.delete("v1");
    expect(last().method).toBe("DELETE");
  });

  it("update, updateMetadata y updateProviders: cuerpos exactos", async () => {
    const { c, last } = one(200, { id: "v1" });
    await c.speech.voices.update("v1", { name: "Nueva" });
    expect(last().method).toBe("PATCH");
    expect(last().url.pathname).toBe("/api/v1/voices/v1");
    expect(last().json()).toEqual({ name: "Nueva" });
    await c.speech.voices.updateMetadata("v1", { countryId: "c", newRegionName: "Bogotá" });
    expect(last().url.pathname).toBe("/api/v1/voices/v1/metadata");
    expect(last().json()).toEqual({ countryId: "c", newRegionName: "Bogotá" });
    await c.speech.voices.updateProviders("v1", { p1: true, p2: false });
    expect(last().url.pathname).toBe("/api/v1/voices/v1/providers");
    expect(last().json()).toEqual({ providers: { p1: true, p2: false } });
  });

  it("clone: multipart con 2 muestras y 2 providerIds repetidos", async () => {
    const { c, last } = one(201, { id: "v1", warnings: [] });
    await c.speech.voices.clone({
      name: "Mi voz",
      audio_sample: [new Blob([new Uint8Array([1])]), { data: Buffer.from([2, 2]), filename: "b.mp3" }],
      providerIds: ["p1", "p2"],
      sample_text: "texto",
      language_code: "es",
    });
    expect(last().method).toBe("POST");
    expect(last().url.pathname).toBe("/api/v1/voices/clone");
    const form = last().body as FormData;
    expect(form.get("name")).toBe("Mi voz");
    const samples = form.getAll("audio_sample") as File[];
    expect(samples.map((s) => s.name)).toEqual(["sample-1", "b.mp3"]);
    expect(samples.map((s) => s.size)).toEqual([1, 2]);
    expect(form.getAll("providerIds")).toEqual(["p1", "p2"]);
    expect(form.get("sample_text")).toBe("texto");
    expect(form.get("language_code")).toBe("es");
  });

  it("clone: valida muestras (1..20) y proveedores antes de la red", () => {
    const { c, w } = one(201, {});
    const blob = new Blob([new Uint8Array([1])]);
    expect(() => c.speech.voices.clone({ name: "x", audio_sample: [], providerIds: ["p"] })).toThrow(TypeError);
    expect(() =>
      c.speech.voices.clone({ name: "x", audio_sample: Array(21).fill(blob) as Blob[], providerIds: ["p"] }),
    ).toThrow(TypeError);
    expect(() => c.speech.voices.clone({ name: "x", audio_sample: blob, providerIds: [] })).toThrow(/providerIds/);
    expect(w.requests).toHaveLength(0);
  });
});

describe("speech.models, providers y countries", () => {
  it("rutas", async () => {
    const { c, last } = one(200, []);
    await c.speech.models.list();
    expect(last().url.href).toBe(`${SPEECH_BASE}/tts-models`);
    await c.speech.models.get("m1");
    expect(last().url.pathname).toBe("/api/v1/tts-models/m1");
    await c.speech.models.languages();
    expect(last().url.pathname).toBe("/api/v1/tts-models/languages");
    await c.speech.models.liteLanguages();
    expect(last().url.pathname).toBe("/api/v1/tts-models/languages/lite");
    await c.speech.models.config();
    expect(last().url.pathname).toBe("/api/v1/tts-models/config");
    await c.speech.providers.list();
    expect(last().url.pathname).toBe("/api/v1/providers");
    await c.speech.countries.list();
    expect(last().url.pathname).toBe("/api/v1/countries");
    await c.speech.countries.regions("co");
    expect(last().url.pathname).toBe("/api/v1/countries/co/regions");
  });
});

describe("calidad expressive", () => {
  it("el proveedor fishaudio llega con su etiqueta", async () => {
    const provider = { id: "p4", name: "fishaudio", label: "Expressive", description: "d" };
    const { c } = one(200, [provider]);
    expect(await c.speech.providers.list()).toEqual([provider]);
  });

  it("generate envía las emociones entre corchetes tal cual y sin advanced_params", async () => {
    const { c, last } = one(201, { id: "a1" });
    const text = "[emocionado] Hola [susurrando] adiós";
    await c.speech.audios.generate({ text, language_code: "es", provider_voice_id: "pv1" });
    expect(last().json()).toEqual({ text, language_code: "es", provider_voice_id: "pv1" });
  });
});

describe("params avanzados", () => {
  it("valores por omisión", () => {
    expect(standardParams()).toEqual({ expressiveness: 50 });
    expect(premiumParams()).toEqual({ pitch: 0, volume: 50, emotion: "neutral" });
    expect(studioParams()).toEqual({ stability: 50, clarity: 75, style: 0 });
  });

  it("rechaza lo fuera de rango, lo no entero y emociones inválidas", () => {
    expect(() => standardParams({ expressiveness: 101 })).toThrow(TypeError);
    expect(() => premiumParams({ pitch: 13 })).toThrow(/entre -12 y 12/);
    expect(() => premiumParams({ pitch: 1.5 })).toThrow(/entero/);
    expect(() => premiumParams({ volume: -1 })).toThrow(TypeError);
    expect(() => premiumParams({ emotion: "furioso" as never })).toThrow(/emotion/);
    expect(() => studioParams({ style: 101 })).toThrow(TypeError);
    expect(() => studioParams({ stability: Number.NaN })).toThrow(TypeError);
    expect(premiumParams({ pitch: -12, emotion: "whisper" })).toMatchObject({ pitch: -12, emotion: "whisper" });
  });
});
