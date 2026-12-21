#!/bin/sh
# Verifica que el paquete construido se puede consumir en los dos formatos que declara
# package.json (CJS y ESM), con sus tipos, y que hace lo esencial sin red (scripts/smoke-dist.cjs).
# Un fallo aquí no lo detecta ningún test sobre src/.
#
# Con --no-build se salta la compilación y usa el dist/ que ya existe: el CI lo usa en Node 18 y 20
# (donde vitest no corre) después de construir con Node 22.
set -eu

cd "$(dirname "$0")/.."

if [ "${1:-}" != "--no-build" ]; then
  pnpm run build
fi

echo "→ Comprobando require() (CJS, campo main)"
node scripts/smoke-dist.cjs cjs

echo "→ Comprobando import (ESM, campo module)"
node scripts/smoke-dist.cjs esm

echo "→ Comprobando que existen las declaraciones de tipos"
test -f dist/index.d.ts || { echo "falta dist/index.d.ts"; exit 1; }
test -f dist/index.d.mts || { echo "falta dist/index.d.mts"; exit 1; }
echo "  tipos ok"

echo "→ Comprobando que el paquete no arrastra dependencias de ejecución"
node -e "
const p = require('./package.json');
if (p.dependencies && Object.keys(p.dependencies).length) { console.error('hay dependencias de ejecución'); process.exit(1); }
console.log('  sin dependencias ok');
"
