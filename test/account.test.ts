import { describe, expect, it } from "vitest";
import { ACCOUNT_BASE, jsonResponse, World } from "./helpers.js";

const ME = { id: "u1", active_organization_id: "org-1", organizations: [], needs_organization: false };

function setup(extra?: (path: string) => Response | undefined) {
  const w = new World();
  w.api = (req) => {
    const p = req.url.pathname;
    const x = extra?.(p);
    if (x) return x;
    if (p === "/api/v1/me") return jsonResponse(200, ME);
    return jsonResponse(200, { items: [] });
  };
  return w;
}

describe("account", () => {
  it("me() usa GET /me", async () => {
    const w = setup();
    const me = await w.client().account.me();
    expect(me.id).toBe("u1");
    expect(w.apiRequests[0]!.url.href).toBe(`${ACCOUNT_BASE}/me`);
  });

  it("organizationId() lee /me una sola vez y lo guarda", async () => {
    const w = setup();
    const c = w.client();
    expect(await c.account.organizationId()).toBe("org-1");
    expect(await c.account.organizationId()).toBe("org-1");
    expect(w.apiRequests).toHaveLength(1);
  });

  it("organizationId() falla si la clave no tiene organización activa y no lo guarda", async () => {
    const w = new World();
    w.api = () => jsonResponse(200, { ...ME, active_organization_id: null });
    await expect(w.client().account.organizationId()).rejects.toThrow(/organización activa/);
  });

  it("wallet.get usa la organización de la clave, u otra si se pasa", async () => {
    const w = setup((p) => (p.endsWith("/wallet") ? jsonResponse(200, { available_usd: "1.50" }) : undefined));
    const c = w.client();
    const wallet = await c.account.wallet.get();
    expect(wallet.available_usd).toBe("1.50");
    expect(w.apiRequests.map((r) => r.url.pathname)).toEqual([
      "/api/v1/me",
      "/api/v1/organizations/org-1/wallet",
    ]);
    await c.account.wallet.get({ organizationId: "otra" });
    expect(w.apiRequests.at(-1)!.url.pathname).toBe("/api/v1/organizations/otra/wallet");
  });

  it("listTransactions: query en snake_case y omite lo no dado", async () => {
    const w = setup();
    const c = w.client();
    await c.account.wallet.listTransactions();
    expect(w.apiRequests.at(-1)!.url.search).toBe("");
    await c.account.wallet.listTransactions({
      page: 2,
      pageSize: 5,
      type: "consumption",
      product: "speech",
      workspaceId: "ws-1",
    });
    const q = w.apiRequests.at(-1)!.url.searchParams;
    expect(Object.fromEntries(q)).toEqual({
      page: "2",
      page_size: "5",
      type: "consumption",
      product: "speech",
      workspace_id: "ws-1",
    });
    expect(w.apiRequests.at(-1)!.method).toBe("GET");
  });

  it("listHolds y listWorkspaces desenvuelven items", async () => {
    const w = setup((p) =>
      p.endsWith("/holds")
        ? jsonResponse(200, { items: [{ id: "h1" }] })
        : p.endsWith("/wallet/workspaces")
          ? jsonResponse(200, { items: [{ workspace_id: "w1" }] })
          : undefined,
    );
    const c = w.client();
    expect(await c.account.wallet.listHolds({ status: "settled" })).toEqual([{ id: "h1" }]);
    expect(w.apiRequests.at(-1)!.url.search).toBe("?status=settled");
    expect(await c.account.wallet.listWorkspaces()).toEqual([{ workspace_id: "w1" }]);
  });

  it("billing.listPackages desenvuelve items; createCheckout manda package_id y success_url solo si se da", async () => {
    const w = setup((p) =>
      p === "/api/v1/billing/packages"
        ? jsonResponse(200, { items: [{ id: "p1", name: "10", price_usd: "10.00" }] })
        : p.endsWith("/billing/checkout")
          ? jsonResponse(201, { checkout_id: "c", checkout_url: "https://pay" })
          : undefined,
    );
    const c = w.client();
    expect(await c.account.billing.listPackages()).toHaveLength(1);
    const r = await c.account.billing.createCheckout({ packageId: "p1" });
    expect(r.checkout_url).toBe("https://pay");
    const req = w.apiRequests.at(-1)!;
    expect(req.method).toBe("POST");
    expect(req.url.pathname).toBe("/api/v1/organizations/org-1/billing/checkout");
    expect(req.json()).toEqual({ package_id: "p1" });
    await c.account.billing.createCheckout({ packageId: "p1", successUrl: "https://a.test/ok", organizationId: "o2" });
    expect(w.apiRequests.at(-1)!.json()).toEqual({ package_id: "p1", success_url: "https://a.test/ok" });
    expect(w.apiRequests.at(-1)!.url.pathname).toBe("/api/v1/organizations/o2/billing/checkout");
  });

  it("listTransactionsAll recorre las páginas con page_size y para por total", async () => {
    const w = new World();
    w.api = (req) => {
      if (req.url.pathname === "/api/v1/me") return jsonResponse(200, ME);
      const page = Number(req.url.searchParams.get("page"));
      const items = page < 3 ? [{ id: `t${page}a` }, { id: `t${page}b` }] : [{ id: "t3a" }];
      return jsonResponse(200, { items, page, page_size: 2, total: 5 });
    };
    const out: string[] = [];
    for await (const t of w.client().account.wallet.listTransactionsAll({ pageSize: 2 })) out.push(t.id);
    expect(out).toEqual(["t1a", "t1b", "t2a", "t2b", "t3a"]);
    expect(w.apiRequests.filter((r) => r.url.pathname.includes("transactions"))).toHaveLength(3);
  });
});
