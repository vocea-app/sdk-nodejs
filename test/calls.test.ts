import { describe, expect, it } from "vitest";
import { CALLS_BASE, jsonResponse, World, type Rec } from "./helpers.js";

const W = "7b0d0c3e-1111-4222-8333-444455556666";

function one(status: number, body: unknown, headers: Record<string, string> = {}) {
  const w = new World();
  w.api = () => jsonResponse(status, body, headers);
  return { w, c: w.client(), last: (): Rec => w.apiRequests.at(-1)! };
}

describe("calls: referencia y espacios de trabajo", () => {
  it("dataDeclaration, templates, countries, workspaces", async () => {
    const { c, last, w } = one(200, { version: "2026-10", text: "…" });
    expect((await c.calls.dataDeclaration()).version).toBe("2026-10");
    expect(last().url.href).toBe(`${CALLS_BASE}/data-declaration`);
    w.api = () => jsonResponse(200, { templates: [{ id: "t", title: "T" }] });
    expect(await c.calls.templates.list()).toEqual([{ id: "t", title: "T" }]);
    expect(last().url.pathname).toBe("/api/v1/templates");
    w.api = () => jsonResponse(200, { countries: [{ code: "CO" }] });
    expect(await c.calls.countries.list()).toEqual([{ code: "CO" }]);
    w.api = () => jsonResponse(200, { workspaces: [{ id: W }] });
    expect(await c.calls.workspaces.list()).toEqual([{ id: W }]);
    w.api = () => jsonResponse(200, { id: W });
    await c.calls.workspaces.get(W);
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}`);
  });

  it("voices, metrics, callerIds y schedule cuelgan del espacio de trabajo", async () => {
    const { c, last, w } = one(200, { voices: [{ id: "v" }] });
    expect(await c.calls.voices.list(W)).toEqual([{ id: "v" }]);
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/voices`);
    w.api = () => jsonResponse(200, {});
    await c.calls.metrics.get(W);
    expect(last().url.search).toBe("");
    await c.calls.metrics.get(W, { from: "2026-12-01", to: "2026-12-20", tz: "America/Bogota" });
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/metrics`);
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      from: "2026-12-01",
      to: "2026-12-20",
      tz: "America/Bogota",
    });
    await c.calls.callerIds.get(W);
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/caller-ids`);
    await c.calls.schedule.get(W);
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/call-schedule`);
  });

  it("un workspaceId raro se codifica en la ruta", async () => {
    const { c, last } = one(200, {});
    await c.calls.workspaces.get("a/b?c");
    expect(last().url.pathname).toBe("/api/v1/workspaces/a%2Fb%3Fc");
  });
});

describe("calls.agents", () => {
  it("list/get/create/replace/delete", async () => {
    const { c, last, w } = one(200, { agents: [{ id: "a1" }] });
    expect(await c.calls.agents.list(W)).toEqual([{ id: "a1" }]);
    w.api = () => jsonResponse(200, { id: "a1" });
    await c.calls.agents.get(W, "a1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/agents/a1`);

    const body = { name: "Ventas", voice_id: "v1", max_duration_s: 60, tools: ["colgar" as const] };
    w.api = () => jsonResponse(201, { id: "a1", prompt: "p" });
    await c.calls.agents.create(W, body);
    expect(last().method).toBe("POST");
    expect(last().json()).toEqual(body);
    w.api = () => jsonResponse(200, { id: "a1" });
    await c.calls.agents.replace(W, "a1", body);
    expect(last().method).toBe("PUT");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/agents/a1`);
    expect(last().json()).toEqual(body);
    w.api = () => jsonResponse(204, null);
    await c.calls.agents.delete(W, "a1");
    expect(last().method).toBe("DELETE");
  });

  it("nunca envía campos que el llamador no puso (nada de null por omisión)", async () => {
    const { c, last } = one(201, { id: "a1" });
    await c.calls.agents.create(W, { name: "x", voice_id: "v" });
    expect(last().body).toBe('{"name":"x","voice_id":"v"}');
  });
});

describe("calls.calls", () => {
  it("list con limit/offset y listAll recorre por offset", async () => {
    const w = new World();
    w.api = (req) => {
      const offset = Number(req.url.searchParams.get("offset") ?? 0);
      const calls = [{ id: `c${offset}` }, { id: `c${offset + 1}` }].slice(0, offset >= 4 ? 1 : 2);
      return jsonResponse(200, { calls, total: 5, limit: 2, offset });
    };
    const c = w.client();
    await c.calls.calls.list(W, { limit: 2, offset: 4 });
    expect(w.apiRequests[0]!.url.search).toBe("?limit=2&offset=4");
    w.requests.length = 0;
    const ids: string[] = [];
    for await (const x of c.calls.calls.listAll(W, { limit: 2 })) ids.push(x.id);
    expect(ids).toEqual(["c0", "c1", "c2", "c3", "c4"]);
    expect(w.apiRequests.map((r) => r.url.searchParams.get("offset"))).toEqual(["0", "2", "4"]);
  });

  it("get y cancel", async () => {
    const { c, last } = one(200, { id: "c1" });
    await c.calls.calls.get(W, "c1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/calls/c1`);
    await c.calls.calls.cancel(W, "c1");
    expect(last().method).toBe("POST");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/calls/c1/cancel`);
    expect(last().body).toBeNull();
  });

  it("create: manda el cuerpo tal cual (authorized lo pone el llamador), genera Idempotency-Key y devuelve replayed", async () => {
    const { c, last } = one(201, { id: "c1", kind: "real", status: "queued" });
    const body = { agent_id: "a1", to: "+573001112233", authorized: true as const, variables: { nombre: "Ana" } };
    const r = await c.calls.calls.create(W, body);
    expect(last().json()).toEqual(body);
    expect(last().method).toBe("POST");
    expect(last().headers.get("idempotency-key")).toBe(r.idempotencyKey);
    expect(r.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.replayed).toBe(false);
    expect(r.id).toBe("c1");
  });

  it("create con clave propia y con respuesta repetida", async () => {
    const { c, last } = one(200, { id: "c1" }, { "Idempotency-Replayed": "true" });
    const r = await c.calls.calls.create(
      W,
      { agent_id: "a", to: "+57", authorized: true, schedule: { local_date: "2026-12-25", local_time: "10:00" } },
      { idempotencyKey: "k-1" },
    );
    expect(last().headers.get("idempotency-key")).toBe("k-1");
    expect(r).toMatchObject({ idempotencyKey: "k-1", replayed: true });
  });

  it("getRecording: ?download=1 solo si se pide", async () => {
    const { c, last } = one(200, { url: "https://r2/x", expires_at: "2026-12-21T00:00:00Z" });
    await c.calls.calls.getRecording(W, "c1");
    expect(last().url.search).toBe("");
    const r = await c.calls.calls.getRecording(W, "c1", { download: true });
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/calls/c1/recording`);
    expect(last().url.search).toBe("?download=1");
    expect(r.url).toBe("https://r2/x");
  });
});

describe("calls.campaigns", () => {
  it("list con filtros, get, create, update y delete", async () => {
    const { c, last, w } = one(200, { campaigns: [], next_cursor: null });
    await c.calls.campaigns.list(W, { status: "running", cursor: "cu", limit: 10 });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({ status: "running", cursor: "cu", limit: "10" });
    w.api = () => jsonResponse(200, { id: "k1" });
    await c.calls.campaigns.get(W, "k1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1`);
    w.api = () => jsonResponse(201, { id: "k1" });
    await c.calls.campaigns.create(W, { name: "Dic", agent_id: "a1", schedule: null });
    expect(last().json()).toEqual({ name: "Dic", agent_id: "a1", schedule: null });
    await c.calls.campaigns.update(W, "k1", { max_concurrency: 5 });
    expect(last().method).toBe("PATCH");
    expect(last().json()).toEqual({ max_concurrency: 5 });
    w.api = () => jsonResponse(204, null);
    await c.calls.campaigns.delete(W, "k1");
    expect(last().method).toBe("DELETE");
  });

  it("start (con y sin startAt), pause, resume, cancel y progress", async () => {
    const { c, last } = one(200, { id: "k1" });
    await c.calls.campaigns.start(W, "k1");
    expect(last().method).toBe("POST");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/start`);
    expect(last().body).toBeNull();
    await c.calls.campaigns.start(W, "k1", { startAt: "2026-12-22T10:00:00Z" });
    expect(last().json()).toEqual({ start_at: "2026-12-22T10:00:00Z" });
    for (const verb of ["pause", "resume", "cancel"] as const) {
      await c.calls.campaigns[verb](W, "k1");
      expect(last().method).toBe("POST");
      expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/${verb}`);
    }
    await c.calls.campaigns.progress(W, "k1");
    expect(last().method).toBe("GET");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/progress`);
  });

  it("listAll sigue next_cursor hasta null", async () => {
    const w = new World();
    w.api = (req) => {
      const cur = req.url.searchParams.get("cursor");
      if (!cur) return jsonResponse(200, { campaigns: [{ id: "1" }, { id: "2" }], next_cursor: "A" });
      if (cur === "A") return jsonResponse(200, { campaigns: [{ id: "3" }], next_cursor: "B" });
      return jsonResponse(200, { campaigns: [{ id: "4" }], next_cursor: null });
    };
    const ids: string[] = [];
    for await (const k of w.client().calls.campaigns.listAll(W, { status: "draft" })) ids.push(k.id);
    expect(ids).toEqual(["1", "2", "3", "4"]);
    expect(w.apiRequests.every((r) => r.url.searchParams.get("status") === "draft")).toBe(true);
    expect(w.apiRequests.every((r) => r.url.searchParams.get("limit") === "200")).toBe(true);
  });
});

describe("calls.orders", () => {
  const BODY = {
    orders: [{ external_id: "e1", phone: "3001112233", variables: { nombre: "Ana" } }],
    data_declaration: { accepted: true as const, version: "2026-10" },
  };

  it("create: cuerpo tal cual (declaración explícita), Idempotency-Key e idempotencyKey/replayed", async () => {
    const { c, last } = one(200, { results: [], summary: {}, replayed: true }, { "Idempotency-Replayed": "true" });
    const r = await c.calls.orders.create(W, "k1", BODY);
    expect(last().method).toBe("POST");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/orders`);
    expect(last().json()).toEqual(BODY);
    expect(last().headers.get("idempotency-key")).toBe(r.idempotencyKey);
    expect(r.replayed).toBe(true);
  });

  it("create: replayed false si ni cabecera ni cuerpo lo dicen", async () => {
    const { c } = one(200, { results: [], summary: {} });
    expect((await c.calls.orders.create(W, "k1", BODY, { idempotencyKey: "z" })).replayed).toBe(false);
  });

  it("list/get/listAll", async () => {
    const { c, last, w } = one(200, { orders: [], next_cursor: null });
    await c.calls.orders.list(W, "k1", { status: "pending", outcome: "ok", q: "ana", cursor: "c", limit: 7 });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      status: "pending",
      outcome: "ok",
      q: "ana",
      cursor: "c",
      limit: "7",
    });
    w.api = () => jsonResponse(200, { id: "o1" });
    await c.calls.orders.get(W, "k1", "o1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/orders/o1`);
    w.api = () => jsonResponse(200, { orders: [{ id: "o" }], next_cursor: null });
    const ids: string[] = [];
    for await (const o of c.calls.orders.listAll(W, "k1")) ids.push(o.id);
    expect(ids).toEqual(["o"]);
  });
});

describe("calls.imports", () => {
  it("create: multipart con file, mapping y data_declaration como JSON", async () => {
    const { c, last } = one(202, { id: "b1", status: "queued" });
    const r = await c.calls.imports.create(W, "k1", {
      file: { data: Buffer.from("phone,id\n300,1\n"), filename: "pedidos.csv", contentType: "text/csv" },
      mapping: { phone: "phone", external_id: "id", variables: { nombre: "name" } },
      dataDeclaration: { accepted: true, version: "2026-10" },
    });
    expect(r.status).toBe("queued");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/import`);
    const form = last().body as FormData;
    const file = form.get("file") as File;
    expect(file.name).toBe("pedidos.csv");
    expect(file.type).toBe("text/csv");
    expect(JSON.parse(form.get("mapping") as string)).toEqual({
      phone: "phone",
      external_id: "id",
      variables: { nombre: "name" },
    });
    expect(JSON.parse(form.get("data_declaration") as string)).toEqual({ accepted: true, version: "2026-10" });
    expect(last().headers.get("idempotency-key")).toBeNull();
  });

  it("create sin mapping no manda la parte; list desenvuelve imports; get", async () => {
    const { c, last, w } = one(202, {});
    await c.calls.imports.create(W, "k1", {
      file: Buffer.from("x"),
      dataDeclaration: { accepted: true, version: "v" },
    });
    const form = last().body as FormData;
    expect(form.has("mapping")).toBe(false);
    expect((form.get("file") as File).name).toBe("import.csv");
    w.api = () => jsonResponse(200, { imports: [{ id: "b1" }] });
    expect(await c.calls.imports.list(W, "k1", { limit: 5 })).toEqual([{ id: "b1" }]);
    expect(last().url.search).toBe("?limit=5");
    w.api = () => jsonResponse(200, { id: "b1" });
    await c.calls.imports.get(W, "k1", "b1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/campaigns/k1/import/b1`);
  });
});

describe("calls.callbacks", () => {
  it("list: status como lista separada por comas y nombres de query en snake_case", async () => {
    const { c, last } = one(200, { items: [], next_cursor: null, technical_hold: 0 });
    await c.calls.callbacks.list(W, {
      from: "2026-12-01",
      to: "2026-12-31",
      status: ["scheduled", "overdue"],
      purpose: "sales",
      campaignId: "k1",
      createdBy: "u1",
      cursor: "c",
      limit: 20,
    });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
      status: "scheduled,overdue",
      purpose: "sales",
      campaign_id: "k1",
      created_by: "u1",
      cursor: "c",
      limit: "20",
    });
    await c.calls.callbacks.list(W, { status: "scheduled" });
    expect(last().url.search).toBe("?status=scheduled");
  });

  it("create, reschedule, cancel y pendingBySchedule mandan snake_case y no inventan campos", async () => {
    const { c, last } = one(201, { id: "r1" });
    await c.calls.callbacks.create(W, { originCallId: "c1", localDate: "2026-12-24", localTime: "09:30" });
    expect(last().method).toBe("POST");
    expect(last().json()).toEqual({ origin_call_id: "c1", local_date: "2026-12-24", local_time: "09:30" });
    await c.calls.callbacks.create(W, { originCallId: "c1", localDate: "d", localTime: "t", note: "n" });
    expect(last().json()).toEqual({ origin_call_id: "c1", local_date: "d", local_time: "t", note: "n" });
    await c.calls.callbacks.reschedule(W, "r1", { localDate: "2026-12-26", localTime: "11:00" });
    expect(last().method).toBe("PATCH");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/callbacks/r1`);
    expect(last().json()).toEqual({ local_date: "2026-12-26", local_time: "11:00" });
    await c.calls.callbacks.cancel(W, "r1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/callbacks/r1/cancel`);
    expect(last().body).toBeNull();
    await c.calls.callbacks.cancel(W, "r1", { reason: "handled" });
    expect(last().json()).toEqual({ reason: "handled" });
    await c.calls.callbacks.pendingBySchedule(W);
    expect(last().method).toBe("GET");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/pending-by-schedule`);
    await c.calls.callbacks.get(W, "r1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/callbacks/r1`);
  });
});

describe("calls.notes", () => {
  it("list/get/listAll", async () => {
    const { c, last, w } = one(200, { items: [], next_cursor: null, pending_count: 0 });
    await c.calls.notes.list(W, { status: "pending", reason: "r", campaignId: "k1", cursor: "c", limit: 5 });
    expect(Object.fromEntries(last().url.searchParams)).toEqual({
      status: "pending",
      reason: "r",
      campaign_id: "k1",
      cursor: "c",
      limit: "5",
    });
    w.api = () => jsonResponse(200, { id: "n1" });
    await c.calls.notes.get(W, "n1");
    expect(last().url.pathname).toBe(`/api/v1/workspaces/${W}/notes/n1`);
    w.api = () => jsonResponse(200, { items: [{ id: "n" }], next_cursor: null, pending_count: 1 });
    const out: string[] = [];
    for await (const n of c.calls.notes.listAll(W)) out.push(n.id);
    expect(out).toEqual(["n"]);
  });
});

describe("request (puerta genérica)", () => {
  it("llega a cualquier producto del descubrimiento y a account", async () => {
    const { c, last } = one(200, { ok: true });
    expect(await c.request("calls", "GET", "/workspaces", { query: { limit: 1, x: undefined, ids: [1, 2] } })).toEqual({ ok: true });
    expect(last().url.href).toBe(`${CALLS_BASE}/workspaces?limit=1&ids=1%2C2`);
    await c.request("account", "POST", "/algo", { json: { a: 1 }, idempotencyKey: "k", headers: { "X-Mio": "1", Authorization: "robada" } });
    expect(last().url.href).toBe("https://acc.test/api/v1/algo");
    expect(last().headers.get("idempotency-key")).toBe("k");
    expect(last().headers.get("authorization")).toMatch(/^Bearer vca_/);
    expect(last().headers.get("x-mio")).toBe("1");
  });

  it("204 devuelve undefined y un path sin barra es un TypeError", async () => {
    const { c } = one(204, null);
    expect(await c.request("speech", "DELETE", "/x")).toBeUndefined();
    await expect(c.request("speech", "GET", "x")).rejects.toThrow(TypeError);
  });
});
