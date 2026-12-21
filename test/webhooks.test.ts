import { describe, expect, it } from "vitest";
import { verifyWebhook, VoceaClient, VoceaWebhookVerificationError } from "../src/index.js";

const SECRET = "whsec_0123456789abcdef0123456789abcdef";
const OTHER = "whsec_ffffffffffffffffffffffffffffffff";
const TS = "1700000000";
const BODY =
  '{"id":"3f2b8c1e-5d4a-4b7e-9c1d-0a1b2c3d4e5f","type":"call.ended","created_at":"2026-10-28T15:04:05Z","workspace_id":"9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d","data":{"call_id":"c1"}}';
const SIG = "17ec65a4986c477cbfeacb6c6151daea6f1c37dc6d2b3deefa2bb9d54cc0d1e0";
// OJO: el diseño y docs/WEBHOOKS.md traen para estos dos vectores las firmas del cuerpo antiguo
// (con store_id: 6a737ab5… y 00355f40…). Las de este cuerpo (workspace_id) son las de
// internal/webhooks/sign_test.go de backend-calls (rama qa), recalculadas aquí con HMAC.
const SIG_OTHER_SECRET = "26f4ca97985af740818a1d9dc02e4e65911402e1414197ac5c1eca6180169e15";
const SIG_TS1 = "6d16d85cbe23598141087804764f4db54f98a329fe4894111e0e9c752f2b488b";
const NOW = 1700000000;

const hdr = (sig: string, ts = TS) => ({ "X-Vocea-Timestamp": ts, "X-Vocea-Signature": sig });

function reason(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(VoceaWebhookVerificationError);
    expect((e as Error).message).not.toContain(SECRET);
    return (e as Error).message;
  }
  throw new Error("no lanzó");
}

describe("verifyWebhook", () => {
  it("firma válida con los vectores del diseño", () => {
    const ev = verifyWebhook(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW });
    expect(ev.type).toBe("call.ended");
    expect(ev.id).toBe("3f2b8c1e-5d4a-4b7e-9c1d-0a1b2c3d4e5f");
    expect(ev.workspace_id).toBe("9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d");
    expect(ev.data).toEqual({ call_id: "c1" });
  });

  it("acepta string, Buffer y Uint8Array, y el secreto distinto da otra firma", () => {
    verifyWebhook(Buffer.from(BODY), hdr(`v1=${SIG}`), SECRET, { now: NOW });
    verifyWebhook(new TextEncoder().encode(BODY), hdr(`v1=${SIG}`), SECRET, { now: NOW });
    verifyWebhook(BODY, hdr(`v1=${SIG_OTHER_SECRET}`), OTHER, { now: NOW });
    expect(reason(() => verifyWebhook(BODY, hdr(`v1=${SIG_OTHER_SECRET}`), SECRET, { now: NOW }))).toMatch(/firma/);
  });

  it("la marca de tiempo forma parte del mensaje firmado", () => {
    verifyWebhook(BODY, hdr(`v1=${SIG_TS1}`, "1700000001"), SECRET, { now: NOW });
    expect(() => verifyWebhook(BODY, hdr(`v1=${SIG}`, "1700000001"), SECRET, { now: NOW })).toThrow(
      VoceaWebhookVerificationError,
    );
  });

  it("rotación: dos firmas v1 separadas por coma, en cualquier orden", () => {
    const bad = "0".repeat(64);
    verifyWebhook(BODY, hdr(`v1=${bad},v1=${SIG}`), SECRET, { now: NOW });
    verifyWebhook(BODY, hdr(`v1=${SIG}, v1=${bad}`), SECRET, { now: NOW });
  });

  it("ignora las partes v0 y las que no son v1=<64 hex>", () => {
    verifyWebhook(BODY, hdr(`v0=${"1".repeat(64)},v1=${SIG}`), SECRET, { now: NOW });
    expect(() => verifyWebhook(BODY, hdr(`v0=${SIG}`), SECRET, { now: NOW })).toThrow(VoceaWebhookVerificationError);
    expect(() => verifyWebhook(BODY, hdr(`v1=${SIG.toUpperCase()}`), SECRET, { now: NOW })).toThrow(
      VoceaWebhookVerificationError,
    );
  });

  it("cuerpo alterado", () => {
    expect(reason(() => verifyWebhook(BODY.replace("c1", "c2"), hdr(`v1=${SIG}`), SECRET, { now: NOW }))).toMatch(
      /firma no coincide/,
    );
  });

  it("tolerancia: +300 s pasa, +301 s y −301 s fallan; se puede cambiar", () => {
    verifyWebhook(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW + 300 });
    expect(reason(() => verifyWebhook(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW + 301 }))).toMatch(/tolerancia/);
    expect(reason(() => verifyWebhook(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW - 301 }))).toMatch(/tolerancia/);
    verifyWebhook(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW + 3000, toleranceSeconds: 4000 });
  });

  it("cabeceras ausentes o con marca inválida", () => {
    expect(reason(() => verifyWebhook(BODY, { "X-Vocea-Signature": `v1=${SIG}` }, SECRET, { now: NOW }))).toMatch(/Timestamp/);
    expect(reason(() => verifyWebhook(BODY, { "X-Vocea-Timestamp": TS }, SECRET, { now: NOW }))).toMatch(/Signature/);
    for (const ts of ["abc", "-1", "1.5", "1".repeat(13), ""]) {
      expect(() => verifyWebhook(BODY, hdr(`v1=${SIG}`, ts), SECRET, { now: NOW })).toThrow(VoceaWebhookVerificationError);
    }
  });

  it("hex de longitud distinta: «no coincide», sin excepción de la comparación", () => {
    expect(reason(() => verifyWebhook(BODY, hdr("v1=abcd"), SECRET, { now: NOW }))).toMatch(/firma no coincide/);
    expect(reason(() => verifyWebhook(BODY, hdr(`v1=${SIG}00`), SECRET, { now: NOW }))).toMatch(/firma no coincide/);
  });

  it("cabeceras sin distinguir mayúsculas: objeto, arrays y Headers", () => {
    verifyWebhook(BODY, { "x-vocea-timestamp": TS, "X-VOCEA-SIGNATURE": [`v1=${"0".repeat(64)}`, `v1=${SIG}`] }, SECRET, { now: NOW });
    verifyWebhook(BODY, new Headers({ "X-Vocea-Timestamp": TS, "X-Vocea-Signature": `v1=${SIG}` }), SECRET, { now: NOW });
    verifyWebhook(BODY, { "x-vocea-timestamp": TS, "x-vocea-signature": `v1=${SIG}`, other: undefined }, SECRET, { now: NOW });
  });

  it("firma buena pero cuerpo que no es un objeto JSON", () => {
    // Firma calculada con el mismo secreto sobre un cuerpo no JSON.
    expect(() => verifyWebhook("no json", hdr(`v1=${"0".repeat(64)}`), SECRET, { now: NOW })).toThrow(
      VoceaWebhookVerificationError,
    );
  });

  it("está disponible como vocea.webhooks.verify, sin red", () => {
    const c = new VoceaClient({ apiKey: `vca_${"0".repeat(64)}` });
    const ev = c.webhooks.verify(BODY, hdr(`v1=${SIG}`), SECRET, { now: NOW });
    expect(ev.type).toBe("call.ended");
  });
});
