import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/index.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as Record<string, unknown>;

describe("paquete", () => {
  it("la versión del código es la de package.json (1.0.0)", () => {
    expect(pkg.version).toBe("1.0.0");
    expect(VERSION).toBe(pkg.version);
  });

  it("cero dependencias de ejecución y Node >= 18", () => {
    expect(pkg.dependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect((pkg.engines as { node: string }).node).toBe(">=18");
    expect(pkg.name).toBe("@vocea.app/sdk");
  });
});
