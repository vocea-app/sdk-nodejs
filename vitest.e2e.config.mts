import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  test: {
    // Lee .env (ignorado por git) con todas las variables, no solo las VITE_*.
    env: loadEnv(mode, process.cwd(), ""),
    include: ["e2e/**/*.e2e.test.ts"],
    // La API real puede tardar; el default de 5 s se queda corto (generar, clonar, llamadas).
    testTimeout: 120_000,
    // Peticiones reales contra una cuenta compartida: sin paralelismo.
    fileParallelism: false,
  },
}));
