// Contra un servidor HTTP real en un puerto efímero (127.0.0.1) y el `fetch` real de Node.
// Cubre lo que un `fetch` falso no puede: multipart real, cabeceras reales, ECONNREFUSED real.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { VoceaClient, VoceaConnectionError } from "../src/index.js";
import { KEY } from "./helpers.js";

// Se captura al importar el módulo: setup.ts sustituye el global en cada test.
const realFetch = globalThis.fetch;

interface Seen {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: Buffer;
}

let server: Server;
let base: string;
let seen: Seen[];
let speechBase: () => string;
let route: (req: Seen, res: ServerResponse) => void;

async function closedPort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}

beforeEach(async () => {
  seen = [];
  route = (_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
  };
  speechBase = () => `${base}/speech/v1`;
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const s: Seen = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) };
      seen.push(s);
      if (s.url === "/.well-known/vocea.json") {
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "max-age=3600" });
        res.end(
          JSON.stringify({
            version: 1,
            account: { api_base_url: `${base}/account/v1`, app_url: base },
            products: [
              { code: "speech", name: "Speech", api_base_url: speechBase(), app_url: base },
              { code: "calls", name: "Calls", api_base_url: `${base}/calls/v1`, app_url: base },
            ],
          }),
        );
        return;
      }
      route(s, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((r) => server.close(() => r()));
});

const client = (extra = {}) =>
  new VoceaClient({
    apiKey: KEY,
    accountUrl: base,
    fetch: realFetch,
    internal: { sleep: async () => {} },
    ...extra,
  });

describe("con un servidor HTTP real", () => {
  it("GET con cabeceras reales y JSON decodificado", async () => {
    route = (_r, res) => {
      res.writeHead(200, { "Content-Type": "application/json" }).end('[{"id":"m1"}]');
    };
    const models = await client({ appInfo: "t/1" }).speech.models.list();
    expect(models).toEqual([{ id: "m1" }]);
    const disc = seen[0]!;
    expect(disc.headers.authorization).toBeUndefined();
    const req = seen.at(-1)!;
    expect(req.url).toBe("/speech/v1/tts-models");
    expect(req.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(req.headers["user-agent"]).toMatch(/^vocea-sdk-node\/1\.1\.0 node\/\d+\.\d+\.\d+ t\/1$/);
  });

  it("transcribe: multipart real con la parte audio y language en la query", async () => {
    route = (_r, res) => {
      res.writeHead(201, { "Content-Type": "application/json" }).end('{"transcript":"hola"}');
    };
    await client().speech.stt.transcribe({ data: Buffer.from("RIFFxxxx"), filename: "a.wav", contentType: "audio/wav" }, { language: "es-CO" });
    const req = seen.at(-1)!;
    expect(req.url).toBe("/speech/v1/stt/transcribe?language=es-CO");
    expect(req.headers["content-type"]).toMatch(/^multipart\/form-data; boundary=/);
    const text = req.body.toString("latin1");
    expect(text).toContain('name="audio"; filename="a.wav"');
    expect(text).toContain("Content-Type: audio/wav");
    expect(text).toContain("RIFFxxxx");
  });

  it("clone: partes repetidas de providerIds en el cable real", async () => {
    route = (_r, res) => {
      res.writeHead(201, { "Content-Type": "application/json" }).end("{}");
    };
    await client().speech.voices.clone({
      name: "Voz",
      audio_sample: [Buffer.from("a"), Buffer.from("b")],
      providerIds: ["p1", "p2"],
    });
    const text = seen.at(-1)!.body.toString("latin1");
    expect(text.match(/name="audio_sample"/g)).toHaveLength(2);
    expect(text.match(/name="providerIds"/g)).toHaveLength(2);
  });

  it("imports.create: file, mapping y data_declaration reales", async () => {
    route = (_r, res) => {
      res.writeHead(202, { "Content-Type": "application/json" }).end("{}");
    };
    await client().calls.imports.create("w1", "k1", {
      file: Buffer.from("tel\n300\n"),
      mapping: { phone: "tel" },
      dataDeclaration: { accepted: true, version: "v1" },
    });
    const text = seen.at(-1)!.body.toString("utf8");
    expect(text).toContain('name="file"; filename="import.csv"');
    expect(text).toContain('{"phone":"tel"}');
    expect(text).toContain('{"accepted":true,"version":"v1"}');
  });

  it("descarga: devuelve la Response con el cuerpo binario intacto", async () => {
    route = (_r, res) => {
      res.writeHead(200, { "Content-Type": "audio/mpeg" }).end(Buffer.from([0xff, 0xfb, 0x90, 0x00]));
    };
    const res = await client().speech.audios.download("a1");
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0xff, 0xfb, 0x90, 0x00]);
  });

  it("errores reales: cuerpo de Speech y request id", async () => {
    route = (_r, res) => {
      res
        .writeHead(402, { "Content-Type": "application/json", "X-Request-Id": "rid-9" })
        .end('{"statusCode":402,"errorCode":"INSUFFICIENT_BALANCE"}');
    };
    await expect(
      client().speech.audios.generate({ text: "x", language_code: "es", voice_id: "v" }),
    ).rejects.toMatchObject({ name: "PaymentRequiredError", code: "insufficient_balance", requestId: "rid-9" });
  });

  it("conexión rechazada real ⇒ refresca el descubrimiento y reintenta en la base nueva", async () => {
    const dead = await closedPort();
    speechBase = () => `http://127.0.0.1:${dead}/speech/v1`;
    route = (_r, res) => {
      res.writeHead(201, { "Content-Type": "application/json" }).end('{"id":"a1"}');
    };
    const c = client();
    await c.discovery();
    // La cuenta "mueve" Speech a su servidor vivo.
    speechBase = () => `${base}/speech/v1`;
    const audio = await c.speech.audios.generate({ text: "x", language_code: "es", voice_id: "v" });
    expect(audio).toEqual({ id: "a1" });
    expect(seen.filter((s) => s.url === "/.well-known/vocea.json")).toHaveLength(2);
  });

  it("conexión rechazada sin que el descubrimiento cambie ⇒ VoceaConnectionError tras los reintentos", async () => {
    const dead = await closedPort();
    speechBase = () => `http://127.0.0.1:${dead}/speech/v1`;
    const err = await client().speech.models.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VoceaConnectionError);
    expect(String(err)).not.toContain(KEY);
  });

  it("timeout real vencido ⇒ VoceaTimeoutError", async () => {
    route = () => {
      /* nunca responde */
    };
    const err = await client({ timeoutMs: 50, maxRetries: 0 }).speech.models.list().catch((e: unknown) => e);
    expect((err as Error).name).toBe("VoceaTimeoutError");
  });
});
