import { describe, expect, it } from "vitest";
import { paginateByCursor, paginateByOffset, paginateByPage } from "../src/core/pagination.js";
import { jsonResponse, World } from "./helpers.js";

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("paginadores genéricos", () => {
  it("por página: 3 páginas y para por total", async () => {
    const pages: number[] = [];
    const out = await collect(
      paginateByPage<number>(async (page) => {
        pages.push(page);
        return { items: [page * 10, page * 10 + 1], total: 6 };
      }, 2),
    );
    expect(out).toEqual([10, 11, 20, 21, 30, 31]);
    expect(pages).toEqual([1, 2, 3]);
  });

  it("por página: para con items vacío aunque total mienta, y usa el tamaño real del servidor", async () => {
    expect(await collect(paginateByPage<number>(async () => ({ items: [], total: 99 }), 10))).toEqual([]);
    // Se pidieron 100 pero el servidor devolvió de 2 en 2: no se corta tras la primera página.
    const calls: number[] = [];
    const out = await collect(
      paginateByPage<number>(async (page) => {
        calls.push(page);
        return { items: [page, page], total: 6, size: 2 };
      }, 100),
    );
    expect(out).toHaveLength(6);
    expect(calls).toEqual([1, 2, 3]);
  });

  it("por offset: avanza por lo recibido y para por total o vacío", async () => {
    const offsets: number[] = [];
    const out = await collect(
      paginateByOffset<number>(async (offset) => {
        offsets.push(offset);
        return { items: offset < 4 ? [1, 2] : [3], total: 5 };
      }),
    );
    expect(out).toEqual([1, 2, 1, 2, 3]);
    expect(offsets).toEqual([0, 2, 4]);
  });

  it("por cursor: para cuando next_cursor es null y no da vueltas con un cursor repetido", async () => {
    const out = await collect(
      paginateByCursor<string>(async (cur) =>
        cur === undefined ? { items: ["a"], next: "x" } : { items: ["b"], next: null },
      ),
    );
    expect(out).toEqual(["a", "b"]);
    let n = 0;
    await collect(
      paginateByCursor<string>(async () => {
        n++;
        return { items: ["a"], next: "x" };
      }),
    );
    expect(n).toBe(2);
  });
});

describe("listAll en Speech", () => {
  it("recorre 3 páginas respetando los filtros y el limit pedido", async () => {
    const w = new World();
    w.api = (req) => {
      const page = Number(req.url.searchParams.get("page"));
      return jsonResponse(200, {
        items: Array.from({ length: page < 3 ? 2 : 1 }, (_, i) => ({ id: `v${page}${i}` })),
        total: 5,
        page,
        limit: 2,
        totalPages: 3,
      });
    };
    const c = w.client();
    const ids = (await collect(c.speech.voices.listPublicAll({ limit: 2, countryId: "co" }))).map((v) => v.id);
    expect(ids).toEqual(["v10", "v11", "v20", "v21", "v30"]);
    expect(w.apiRequests).toHaveLength(3);
    expect(w.apiRequests.every((r) => r.url.searchParams.get("countryId") === "co")).toBe(true);
    expect(w.apiRequests.every((r) => r.url.searchParams.get("limit") === "2")).toBe(true);
  });

  it("sin limit usa 100, el máximo de la ruta", async () => {
    const w = new World();
    w.api = () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 100 });
    type Cli = ReturnType<World["client"]>;
    const calls: ((c: Cli) => AsyncIterable<unknown>)[] = [
      (c: ReturnType<World["client"]>) => c.speech.audios.listAll(),
      (c: ReturnType<World["client"]>) => c.speech.voices.listAll(),
      (c: ReturnType<World["client"]>) => c.speech.voices.exploreAll(),
      (c: ReturnType<World["client"]>) => c.speech.stt.listTranscriptionsAll(),
    ];
    for (const call of calls) await collect(call(w.client()));
    expect(w.apiRequests.map((r) => r.url.searchParams.get("limit"))).toEqual(["100", "100", "100", "100"]);
  });
});
