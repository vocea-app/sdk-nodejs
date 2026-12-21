import { afterEach, beforeEach, vi } from "vitest";

/**
 * Ningún test unitario debe salir a la red. Sustituir `fetch` por uno que lanza convierte un
 * olvido en un fallo ruidoso. Las pruebas pasan su propio `fetch` al cliente (ver helpers.ts) o,
 * en las de integración con un servidor local, capturan el `fetch` real al importar el módulo.
 */
function fetchProhibido(): never {
  throw new Error("Un test unitario ha intentado usar fetch global. Pasa `fetch` al cliente.");
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchProhibido);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
