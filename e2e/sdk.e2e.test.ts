// Suite e2e contra QA. Solo a demanda (`pnpm test:e2e`), NUNCA en CI: sin VOCEA_API_KEY se salta entera.
//
//   VOCEA_API_KEY=vca_…                  clave de QA con los 10 ámbitos, creada por un owner
//   VOCEA_ACCOUNT_URL=https://qa-account.vocea.app
//   VOCEA_E2E_LIMITED_KEY=vca_…          opcional: clave solo con speech:read
//   VOCEA_E2E_WORKSPACE_ID=…             opcional: espacio de trabajo de Calls de esa organización
//   VOCEA_E2E_SPEND=1                    opcional: habilita lo que gasta saldo (mínimo)
//   VOCEA_E2E_CALL_TO=+57…               opcional y aparte: una llamada real a ESE número (el del dueño)
//   VOCEA_E2E_CHECKOUT=1                 opcional: crea una sesión de pago (no cobra a nadie)
//
// Las claves viven en un `.env` local ignorado por git (nunca en el repo ni en el registro de pruebas).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  AuthenticationError,
  InsufficientScopeError,
  NotFoundError,
  PermissionDeniedError,
  VoceaClient,
  VoceaProductUnavailableError,
  type SpeechExploreVoice,
} from "../src/index.js";

const env = (name: string): string | undefined => process.env[name] || undefined;

const apiKey = env("VOCEA_API_KEY");
const accountUrl = env("VOCEA_ACCOUNT_URL");
const limitedKey = env("VOCEA_E2E_LIMITED_KEY");
const workspaceId = env("VOCEA_E2E_WORKSPACE_ID");
const spend = env("VOCEA_E2E_SPEND") === "1";
const callTo = env("VOCEA_E2E_CALL_TO");
const checkout = env("VOCEA_E2E_CHECKOUT") === "1";

describe.skipIf(!apiKey)("e2e contra QA", () => {
  let vocea: VoceaClient;

  beforeAll(() => {
    vocea = new VoceaClient({ apiKey: apiKey as string, accountUrl });
  });

  // ─── A. Sin gastar ───────────────────────────────────────────────────────

  describe("A. lecturas", () => {
    it("discovery() publica speech y calls con base /api/v1", async () => {
      const products = await vocea.products();
      for (const code of ["speech", "calls"]) {
        const p = products.find((x) => x.code === code);
        expect(p, `falta el producto ${code}`).toBeDefined();
        expect(p!.api_base_url).toMatch(/^https:\/\/.+\/api\/v1$/);
      }
      if (accountUrl?.includes("qa-")) {
        expect(products.every((p) => p.api_base_url.includes("qa-"))).toBe(true);
      }
    });

    it("account: me, organizationId, wallet, movimientos, retenciones, espacios, paquetes", async () => {
      const me = await vocea.account.me();
      expect(me.organizations).toHaveLength(1);
      expect(me.needs_organization).toBe(false);
      const orgId = await vocea.account.organizationId();
      expect(orgId).toBe(me.active_organization_id);

      const wallet = await vocea.account.wallet.get();
      expect(wallet.organization_id).toBe(orgId);
      expect(typeof wallet.available_usd).toBe("string");

      const page = await vocea.account.wallet.listTransactions({ pageSize: 5 });
      expect(Array.isArray(page.items)).toBe(true);
      expect(page.page_size).toBe(5);

      expect(Array.isArray(await vocea.account.wallet.listHolds())).toBe(true);
      expect(Array.isArray(await vocea.account.wallet.listWorkspaces())).toBe(true);
      const packages = await vocea.account.billing.listPackages();
      expect(packages.length).toBeGreaterThan(0);
      expect(typeof packages[0]!.price_usd).toBe("string");
    });

    it("speech: modelos, proveedores, países y listas", async () => {
      const models = await vocea.speech.models.list();
      expect(models.length).toBeGreaterThan(0);
      expect(typeof models[0]!.pricePerMillionUsd).toBe("number");
      const detail = await vocea.speech.models.get(models[0]!.id);
      expect(detail.id).toBe(models[0]!.id);
      expect((await vocea.speech.models.languages()).length).toBeGreaterThan(0);
      expect(Array.isArray(await vocea.speech.models.liteLanguages())).toBe(true);
      const cfg = await vocea.speech.models.config();
      expect(typeof cfg.full).toBe("boolean");

      expect((await vocea.speech.providers.list()).length).toBeGreaterThan(0);
      const countries = await vocea.speech.countries.list();
      expect(countries.length).toBeGreaterThan(0);
      expect(Array.isArray(await vocea.speech.countries.regions(countries[0]!.id))).toBe(true);

      const voices = await vocea.speech.voices.list({ limit: 5 });
      expect(voices.limit).toBe(5);
      expect(Array.isArray((await vocea.speech.voices.listPublic({ limit: 5 })).items)).toBe(true);
      expect(Array.isArray((await vocea.speech.voices.explore({ limit: 5 })).items)).toBe(true);
      expect(Array.isArray((await vocea.speech.audios.list({ limit: 5 })).items)).toBe(true);
      expect(Array.isArray((await vocea.speech.stt.listTranscriptions({ limit: 5 })).items)).toBe(true);
    });

    it("calls: declaración, plantillas, países y espacios", async () => {
      const decl = await vocea.calls.dataDeclaration();
      expect(typeof decl.version).toBe("string");
      expect(typeof decl.text).toBe("string");
      expect(Array.isArray(await vocea.calls.templates.list())).toBe(true);
      expect((await vocea.calls.countries.list()).length).toBeGreaterThan(0);
      expect(Array.isArray(await vocea.calls.workspaces.list())).toBe(true);
    });

    describe.skipIf(!workspaceId)("calls en un espacio de trabajo", () => {
      const ws = workspaceId as string;

      it("lecturas del espacio", async () => {
        expect((await vocea.calls.workspaces.get(ws)).id).toBe(ws);
        expect(Array.isArray(await vocea.calls.agents.list(ws))).toBe(true);
        expect(Array.isArray(await vocea.calls.voices.list(ws))).toBe(true);
        expect((await vocea.calls.metrics.get(ws)).totals).toBeDefined();
        expect(Array.isArray((await vocea.calls.callerIds.get(ws)).numbers)).toBe(true);
        expect(typeof (await vocea.calls.schedule.get(ws)).timezone).toBe("string");

        const calls = await vocea.calls.calls.list(ws, { limit: 5 });
        expect(calls.limit).toBe(5);
        if (calls.calls[0]) {
          expect((await vocea.calls.calls.get(ws, calls.calls[0].id)).id).toBe(calls.calls[0].id);
        }
        expect(Array.isArray((await vocea.calls.campaigns.list(ws)).campaigns)).toBe(true);
        expect(Array.isArray((await vocea.calls.callbacks.list(ws)).items)).toBe(true);
        expect(typeof (await vocea.calls.callbacks.pendingBySchedule(ws)).total).toBe("number");
        expect(typeof (await vocea.calls.notes.list(ws)).pending_count).toBe("number");
      });
    });
  });

  describe("A. errores reales", () => {
    it("una clave inventada da AuthenticationError (una sola petición)", async () => {
      const fake = new VoceaClient({ apiKey: `vca_${"0".repeat(64)}`, accountUrl, maxRetries: 0 });
      await expect(fake.account.me()).rejects.toBeInstanceOf(AuthenticationError);
    });

    it.skipIf(!limitedKey)("una clave solo con speech:read da InsufficientScopeError", async () => {
      const limited = new VoceaClient({ apiKey: limitedKey as string, accountUrl });
      const gen = await limited.speech.audios
        .generate({ text: "Hola.", language_code: "es-ES", voice_id: randomUUID() })
        .catch((e: unknown) => e);
      expect(gen).toBeInstanceOf(InsufficientScopeError);
      expect((gen as InsufficientScopeError).requiredScope).toBe("speech:generate");

      const wallet = await limited.account.wallet.get().catch((e: unknown) => e);
      expect(wallet).toBeInstanceOf(InsufficientScopeError);
      expect((wallet as InsufficientScopeError).requiredScope).toBe("account:wallet.read");
    });

    it("un audio inexistente da NotFoundError", async () => {
      await expect(vocea.speech.audios.get(randomUUID())).rejects.toBeInstanceOf(NotFoundError);
    });

    it("un producto que no existe da VoceaProductUnavailableError", async () => {
      await expect(vocea.request("nope", "GET", "/x")).rejects.toBeInstanceOf(VoceaProductUnavailableError);
    });
  });

  // ─── B. Gastando lo mínimo ───────────────────────────────────────────────

  describe.skipIf(!spend)("B. gasto mínimo (VOCEA_E2E_SPEND=1)", () => {
    it("speech: generate → get → download → transcribe → limpieza → apunte en la billetera", async () => {
      const startedAt = new Date(Date.now() - 2000).toISOString();

      // Voz de la calidad standard (Inworld) del catálogo.
      let voice: SpeechExploreVoice | undefined;
      for await (const v of vocea.speech.voices.exploreAll({ languageCode: "es", limit: 100 })) {
        if (v.source === "provider" && v.providerName === "inworld") {
          voice = v;
          break;
        }
      }
      expect(voice, "no hay voces standard de Inworld en el catálogo").toBeDefined();

      const audio = await vocea.speech.audios.generate({
        text: "Hola.",
        language_code: "es-ES",
        provider_voice_id: voice!.id,
      });
      let transcriptionId: string | undefined;
      try {
        expect(audio.balanceConsumed).toBeGreaterThan(0);
        expect((await vocea.speech.audios.get(audio.id)).id).toBe(audio.id);

        const res = await vocea.speech.audios.download(audio.id);
        expect(res.headers.get("content-type")).toContain("audio/mpeg");
        const bytes = new Uint8Array(await res.arrayBuffer());
        expect(bytes.byteLength).toBeGreaterThan(0);

        const t = await vocea.speech.stt.transcribe(
          { data: bytes, filename: "hola.mp3", contentType: "audio/mpeg" },
          { language: "es-ES" },
        );
        expect(typeof t.transcript).toBe("string");
        const list = await vocea.speech.stt.listTranscriptions({ limit: 5 });
        transcriptionId = list.items.find((x) => x.createdAt >= startedAt)?.id;
        expect(transcriptionId).toBeDefined();
      } finally {
        if (transcriptionId) await vocea.speech.stt.deleteTranscription(transcriptionId);
        await vocea.speech.audios.delete(audio.id);
      }

      // El apunte de consumo puede tardar un instante en aparecer.
      let found = false;
      for (let i = 0; i < 5 && !found; i++) {
        const page = await vocea.account.wallet.listTransactions({
          product: "speech",
          type: "consumption",
          pageSize: 5,
        });
        found = page.items.some((x) => x.created_at >= startedAt);
        if (!found) await new Promise((r) => setTimeout(r, 1500));
      }
      expect(found, "no apareció el apunte de consumo posterior al inicio").toBe(true);
    });

    describe.skipIf(!workspaceId)("calls sin llamar a nadie", () => {
      const ws = workspaceId as string;

      it("agente → campaña en borrador → pedido idempotente → limpieza", async () => {
        const voices = await vocea.calls.voices.list(ws);
        expect(voices.length).toBeGreaterThan(0);
        const decl = await vocea.calls.dataDeclaration();

        const agent = await vocea.calls.agents.create(ws, {
          name: `sdk-e2e-${Date.now()}`,
          voice_id: voices[0]!.id,
          max_duration_s: 60,
        });
        let campaignId: string | undefined;
        try {
          expect((await vocea.calls.agents.get(ws, agent.id)).id).toBe(agent.id);
          const replaced = await vocea.calls.agents.replace(ws, agent.id, {
            name: `${agent.name}-b`,
            voice_id: voices[0]!.id,
            max_duration_s: 60,
          });
          expect(replaced.name).toBe(`${agent.name}-b`);

          const campaign = await vocea.calls.campaigns.create(ws, {
            name: `sdk-e2e-${Date.now()}`,
            agent_id: agent.id,
          });
          campaignId = campaign.id;
          expect(campaign.status).toBe("draft");

          const key = `sdk-e2e-${randomUUID()}`;
          const body = {
            orders: [{ external_id: `e2e-${Date.now()}`, phone: callTo ?? "+573000000000" }],
            data_declaration: { accepted: true as const, version: decl.version },
          };
          try {
            const first = await vocea.calls.orders.create(ws, campaign.id, body, { idempotencyKey: key });
            expect(first.replayed).toBe(false);
            const again = await vocea.calls.orders.create(ws, campaign.id, body, { idempotencyKey: key });
            expect(again.replayed).toBe(true);
            expect((await vocea.calls.orders.list(ws, campaign.id)).orders.length).toBeGreaterThan(0);
          } catch (e) {
            // La organización puede no haber aceptado la responsabilidad del espacio de trabajo
            // (solo el dueño, en la web): se informa y no falla.
            if ((e as { code?: string }).code?.startsWith("workspace_responsibility_required")) {
              console.warn("orders.create: falta aceptar la responsabilidad del espacio de trabajo (web)");
            } else {
              throw e;
            }
          }
        } finally {
          if (campaignId) await vocea.calls.campaigns.delete(ws, campaignId);
          await vocea.calls.agents.delete(ws, agent.id);
        }
      });
    });
  });

  // ─── C. Opcionales y explícitos ──────────────────────────────────────────

  describe.skipIf(!(callTo && workspaceId))("C. llamada real (VOCEA_E2E_CALL_TO)", () => {
    it("calls.create a ese número, repetida con la misma clave devuelve replayed", async () => {
      const ws = workspaceId as string;
      const agent = (await vocea.calls.agents.list(ws))[0];
      expect(agent, "el espacio necesita al menos un agente").toBeDefined();
      const key = `sdk-e2e-call-${randomUUID()}`;
      const body = { agent_id: agent!.id, to: callTo as string, authorized: true as const };
      const first = await vocea.calls.calls.create(ws, body, { idempotencyKey: key });
      expect(first.replayed).toBe(false);
      const again = await vocea.calls.calls.create(ws, body, { idempotencyKey: key });
      expect(again.replayed).toBe(true);
      expect(again.id).toBe(first.id);
      expect((await vocea.calls.calls.get(ws, first.id)).id).toBe(first.id);
    });
  });

  describe.skipIf(!checkout)("C. checkout (VOCEA_E2E_CHECKOUT=1, clave de un owner)", () => {
    it("billing.createCheckout con el primer paquete da una URL https", async () => {
      const [pkg] = await vocea.account.billing.listPackages();
      const r = await vocea.account.billing.createCheckout({ packageId: pkg!.id });
      expect(r.checkout_url).toMatch(/^https:\/\//);
    });
  });

  describe.skipIf(!workspaceId)("C. grabación (pendiente en la API)", () => {
    it("getRecording: hoy se espera 403 (P1); cuando Calls lo arregle, {url, expires_at}", async () => {
      const ws = workspaceId as string;
      const page = await vocea.calls.calls.list(ws, { limit: 100 });
      const withRecording = page.calls.find((c) => c.has_recording);
      if (!withRecording) {
        console.warn("getRecording: ninguna llamada reciente tiene grabación; se omite");
        return;
      }
      const res = await vocea.calls.calls.getRecording(ws, withRecording.id).catch((e: unknown) => e);
      if (res instanceof PermissionDeniedError) {
        console.warn("getRecording: 403 como se esperaba (P1, pendiente en Calls)");
        expect(res.status).toBe(403);
      } else {
        expect(res).toMatchObject({ url: expect.stringMatching(/^https:\/\//) as unknown });
      }
    });
  });
});
