# @vocea.app/sdk

SDK oficial de Vocea para Node.js y TypeScript. **Una sola clave de API de organización** da acceso a la
cuenta (saldo y pagos), a **Speech** (voces, audio, transcripción) y a **Calls** (agentes de voz y campañas),
con el mismo cliente, los mismos errores y los mismos reintentos.

```ts
import { VoceaClient } from "@vocea.app/sdk";

const vocea = new VoceaClient({ apiKey: process.env.VOCEA_API_KEY });
const audio = await vocea.speech.audios.generate({ text: "Hola.", language_code: "es", provider_voice_id: "…" });
console.log(audio.audioUrl, audio.balanceConsumed);
```

- Cero dependencias de ejecución. ESM y CommonJS, con tipos.
- Node.js **18 o superior**, **solo servidor**: una clave de organización no debe ir a un navegador.
- Versión 1.0. Si vienes de la 0.x, lee [la migración](#migración-de-0x-a-10): las claves personales de 0.x ya no funcionan.

## Contenido

- [Instalación](#instalación)
- [Crear una clave](#crear-una-clave)
- [Configuración del cliente](#configuración-del-cliente)
- [Cómo encuentra los servidores (descubrimiento)](#cómo-encuentra-los-servidores-descubrimiento)
- [Cuenta (`vocea.account`)](#cuenta-voceaaccount)
- [Speech (`vocea.speech`)](#speech-voceaspeech)
- [Calls (`vocea.calls`)](#calls-voceacalls)
- [Webhooks de Calls](#webhooks-de-calls)
- [Opciones por petición](#opciones-por-petición)
- [Paginación](#paginación)
- [Subidas y descargas](#subidas-y-descargas)
- [Reintentos e idempotencia](#reintentos-e-idempotencia)
- [Errores](#errores)
- [Puerta genérica (`vocea.request`)](#puerta-genérica-vocearequest)
- [Ámbitos de la clave](#ámbitos-de-la-clave)
- [Desarrollo y pruebas](#desarrollo-y-pruebas)
- [Migración de 0.x a 1.0](#migración-de-0x-a-10)

## Instalación

```sh
npm install @vocea.app/sdk
# o
pnpm add @vocea.app/sdk
```

## Crear una clave

Las claves se crean en la web de la cuenta (**Organización → Claves de API**), las crea un `owner` o `admin`
y llevan **ámbitos**: solo pueden lo que marques. Tienen la forma `vca_` + 64 caracteres hexadecimales y se
muestran una sola vez. La clave actúa como la persona que la creó, con su rol **actual**: si esa persona
deja de ser `owner` o `admin`, la clave deja de valer (`401`).

El SDK envía siempre `Authorization: Bearer <clave>`. La clave nunca aparece en `toString`, `JSON.stringify`,
`util.inspect`, mensajes de error ni registros (se muestra como `vca_xxxxxxxx…`).

## Configuración del cliente

```ts
const vocea = new VoceaClient({
  apiKey: process.env.VOCEA_API_KEY,          // opcional si existe VOCEA_API_KEY
  accountUrl: "https://account.vocea.app", // opcional; por omisión VOCEA_ACCOUNT_URL o este mismo
  timeoutMs: 120_000,                          // por petición, de extremo a extremo (120 s por omisión)
  maxRetries: 2,                               // reintentos (0 los desactiva)
  appInfo: "mi-app/1.2.3",                     // se añade al User-Agent
  fetch: customFetch,                          // transporte propio (pruebas, proxies)
});
```

| Opción | Regla |
|---|---|
| `apiKey` | Argumento > `VOCEA_API_KEY`. Vacía, ausente o sin el prefijo `vca_` ⇒ `VoceaConfigError` **al construir**. |
| `accountUrl` | Argumento > `VOCEA_ACCOUNT_URL` > `https://account.vocea.app`. Debe ser `https://` (se admite `http://` solo hacia `localhost`, `127.0.0.1` o `[::1]`, para pruebas). |
| `timeoutMs` | 120 000 por omisión: generar un audio largo o clonar una voz supera el minuto. |
| `maxRetries` | 2 por omisión (hasta 3 intentos). Ver [Reintentos](#reintentos-e-idempotencia). |

Construir el cliente **no hace red**. `VoceaClient` también expone `discovery()`, `refreshDiscovery()`,
`products()`, `request()` y `webhooks.verify()`.

## Cómo encuentra los servidores (descubrimiento)

El único host escrito en el SDK es `https://account.vocea.app`. De ahí se lee
`GET /.well-known/vocea.json` (público, sin clave), que dice dónde está la API de la cuenta y de cada
producto. No hay ningún host de respaldo en el código.

- Se pide **perezosamente**, en la primera llamada, y se guarda en memoria el tiempo que diga `Cache-Control`
  (entre 30 s y 1 h; 300 s si no lo dice), revalidando con `ETag`.
- Una sola petición en vuelo: 50 llamadas concurrentes hacen un único `GET`.
- Si la cuenta no responde al revalidar, se sigue con la copia caducada hasta 24 h. Sin copia ⇒ `VoceaDiscoveryError`.
- Si una petición a un producto falla **antes de enviarse** (DNS o conexión rechazada), se vuelve a leer el
  descubrimiento una vez y se reintenta en la base nueva: mover un host no rompe a nadie.
- Un producto que el documento no lista da `VoceaProductUnavailableError` (no es un error HTTP). Se vuelve a
  mirar en cada llamada, así que uno que reaparece funciona sin reiniciar.

```ts
const doc = await vocea.discovery();     // { version, account, products[] }
const products = await vocea.products(); // [{ code: "speech", api_base_url, … }, …]
await vocea.refreshDiscovery();          // saltándose la caché
```

## Cuenta (`vocea.account`)

Solo estas rutas de la cuenta aceptan una clave. Gestión de claves, perfil, miembros, organizaciones,
invitaciones y afiliados **no** existen con clave (se hacen en la web: `403 api_key_not_allowed`).

```ts
const me = await vocea.account.me();                  // quién es la clave
const orgId = await vocea.account.organizationId();   // la organización de la clave (se guarda)

const wallet = await vocea.account.wallet.get();      // { available_usd: "12.50", held_usd, status, … }
const page = await vocea.account.wallet.listTransactions({ pageSize: 20, product: "speech", type: "consumption" });
for await (const t of vocea.account.wallet.listTransactionsAll({ product: "calls" })) { /* … */ }
const holds = await vocea.account.wallet.listHolds({ status: "active" });
const workspaces = await vocea.account.wallet.listWorkspaces();

const packages = await vocea.account.billing.listPackages();
const { checkout_url } = await vocea.account.billing.createCheckout({ packageId: packages[0].id });
```

- Los importes de la cuenta y de Calls llegan como **cadena decimal** (`"0.45000000"`): el SDK no los convierte.
- `organizationId` es opcional en cada método; otra distinta de la de la clave da `404 organization_not_found`.
- `createCheckout` no cobra: devuelve la URL de pago de Lemon Squeezy que abre una persona. Exige que quien creó
  la clave sea `owner`.
- Límite de la cuenta: 300 peticiones/min por clave (`429 rate_limited` con `Retry-After`).

## Speech (`vocea.speech`)

```ts
import { standardParams } from "@vocea.app/sdk";

// 1. Elegir una voz del catálogo de los proveedores
const { items } = await vocea.speech.voices.explore({ languageCode: "es", limit: 20 });
const voice = items.find((v) => v.source === "provider");

// 2. Generar y descargar el audio
const audio = await vocea.speech.audios.generate({
  text: "Hola, ¿cómo estás?",
  language_code: "es",
  provider_voice_id: voice.id,             // o voice_id (una voz tuya): exactamente uno
  speed: 1.0,                               // 0,5–1,5
  advanced_params: standardParams({ expressiveness: 70 }),
});
const res = await vocea.speech.audios.download(audio.id);
await fs.promises.writeFile("hola.mp3", Buffer.from(await res.arrayBuffer()));

// 3. Transcribir
const t = await vocea.speech.stt.transcribe(await fs.promises.readFile("nota.ogg"), { language: "es-CO" });
```

| Recurso | Métodos |
|---|---|
| `audios` | `generate`, `list`, `listAll`, `get`, `download`, `delete` |
| `stt` | `transcribe`, `listTranscriptions`, `listTranscriptionsAll`, `deleteTranscription` |
| `voices` | `list`, `listAll`, `listPublic`, `listPublicAll`, `explore`, `exploreAll`, `get`, `sample`, `clone`, `update`, `updateMetadata`, `updateProviders`, `toggleFavorite`, `delete` |
| `models` | `list`, `get`, `languages`, `liteLanguages`, `config` |
| `providers` | `list` |
| `countries` | `list`, `regions` |

Notas:

- Las respuestas de Speech van en `camelCase` (`textContent`, `audioUrl`, `balanceConsumed`); el cuerpo de
  `generate` en `snake_case` y el de `clone` mezcla ambos. Se conserva el nombre del cable tal cual.
- `audioUrl` es la URL pública `…/audios/{id}/play.mp3` (sin credencial).
- **Parámetros avanzados**: cada calidad admite los suyos; uno ajeno da `400 INVALID_ADVANCED_PARAMS`.
  `standardParams`, `premiumParams` y `studioParams` los construyen validando rangos (lanzan `TypeError`).

  | Calidad | Parámetro | Rango | Por omisión |
  |---|---|---|---|
  | `standard` (Inworld) | `expressiveness` | 0–100 | 50 |
  | `premium` (Minimax) | `pitch` | −12 a 12, **entero** (semitonos) | 0 |
  | | `volume` | 0–100 | 50 |
  | | `emotion` | `neutral`, `happy`, `sad`, `angry`, `fearful`, `surprised`, `disgusted`, `whisper` | `neutral` |
  | `studio` (ElevenLabs) | `stability` / `clarity` / `style` | 0–100 | 50 / 75 / 0 |
  | `expressive` (Fish Audio) | ninguno | | |

  **Expressive** no tiene parámetros avanzados: la emoción se escribe en el propio texto, entre corchetes, por
  ejemplo `[emocionado]` o `[susurrando]`.
- **Calidades**: Standard, Premium, Studio y Expressive, para voces del catálogo y clonadas. La decide el
  `tts_model_id`; `speech.providers.list()` devuelve las disponibles (Expressive es el proveedor `fishaudio`).

  ```ts
  await vocea.speech.audios.generate({
    text: "[emocionado] ¡Llegó tu pedido! [susurrando] Es una sorpresa.",
    language_code: "es",
    provider_voice_id: voice.id,            // una voz con providerName "fishaudio"
    tts_model_id: model.id,                 // un modelo de Expressive, de speech.models.list()
  });
  ```

- `clone` necesita `name`, de 1 a 20 muestras (`audio_sample`; 10 s a 5 min en total) y al menos un
  `providerIds` (ids de `speech.providers.list()`). Clonar es gratis. Una organización en prueba recibe
  `402 TRIAL_VOICE_LIMIT_REACHED` al pasar su cupo. Con clave solo se editan o borran las voces que creó quien
  creó la clave (si no, `403 FORBIDDEN`).
- Generar y transcribir cobran de la billetera de la organización. `generate` tiene un límite de 20/min por IP.
- Los argumentos inválidos (`voice_id` y `provider_voice_id` a la vez, `speed` fuera de rango…) lanzan
  `TypeError` **sin** hacer red.

## Calls (`vocea.calls`)

Casi todo cuelga de un **espacio de trabajo**: el primer argumento es su `workspaceId`. Una clave entra como
operador y la respuesta pasa por una lista blanca de campos. Los ámbitos **no se implican entre sí**: para el
detalle completo de una llamada hacen falta `calls:read` **y** `calls:transcripts.read`.

```ts
const [ws] = await vocea.calls.workspaces.list();
const voices = await vocea.calls.voices.list(ws.id);
const agent = await vocea.calls.agents.create(ws.id, { name: "Ventas", voice_id: voices[0].id, max_duration_s: 120 });

const decl = await vocea.calls.dataDeclaration();   // la versión vigente de la declaración de datos
const campaign = await vocea.calls.campaigns.create(ws.id, { name: "Diciembre", agent_id: agent.id });
await vocea.calls.orders.create(ws.id, campaign.id, {
  orders: [{ external_id: "A-1", phone: "3001112233", variables: { nombre: "Ana" } }],
  data_declaration: { accepted: true, version: decl.version },   // lo pasas tú, explícitamente
});
await vocea.calls.campaigns.start(ws.id, campaign.id);           // gasta saldo
```

| Recurso | Métodos |
|---|---|
| `calls` (namespace) | `dataDeclaration` |
| `templates`, `countries` | `list` |
| `workspaces` | `list`, `get` |
| `agents` | `list`, `get`, `create`, `replace`, `delete` |
| `voices` | `list` |
| `metrics`, `callerIds`, `schedule` | `get` |
| `calls.calls` | `list`, `listAll`, `get`, `create`, `cancel` |
| `campaigns` | `list`, `listAll`, `get`, `create`, `update`, `delete`, `start`, `pause`, `resume`, `cancel`, `progress` |
| `orders` | `create`, `list`, `listAll`, `get` |
| `imports` | `create`, `list`, `get` |
| `callbacks` | `list`, `listAll`, `get`, `create`, `reschedule`, `cancel`, `pendingBySchedule` |
| `notes` | `list`, `listAll`, `get` |

Lo que hay que saber:

- **`calls.calls.create` llama a una persona de verdad y gasta saldo.** `authorized: true` es obligatorio y lo
  pones tú: es la confirmación de que la persona autorizó la llamada; el SDK nunca la rellena. Límite: 5/min
  por persona que creó la clave. Con `schedule: { local_date, local_time }` la llamada se agenda.
- **Declaración de datos** (`orders.create`, `imports.create`): `data_declaration` / `dataDeclaration` es
  obligatorio en el tipo y el SDK **no** lo rellena por ti. Si el espacio de trabajo no aceptó su
  responsabilidad (solo el dueño, en la web) recibes `422 workspace_responsibility_required`.
- **Cuerpos estrictos**: Calls rechaza campos desconocidos (`400 invalid_json`). El SDK no envía lo que no
  pasas. `CallsAgentInput` no tiene `variable_settings` (una clave que lo manda recibe `403 owner_only`).
- `agents.replace` es un `PUT`: manda el agente **completo**. `campaigns.update` es un `PATCH` parcial
  (vacío ⇒ `422 empty_patch`).
- `imports.create` sube un CSV (≤ 5 MiB, ≤ 50 000 filas): `{ file, mapping?, dataDeclaration }`.
- Las grabaciones solo se escuchan desde la web: una clave de API no da acceso a ellas.
- Calls no expone con clave: crear o editar espacios de trabajo, gasto y topes, equipo, números propios, lista
  de «no llamar», gestión de webhooks, exportaciones, resolver notas ni `prompt-builder`.

## Webhooks de Calls

Calls firma cada entrega. Los webhooks se configuran en la web; el SDK solo **verifica**, sin red y sin cliente:

```ts
import express from "express";
import { verifyWebhook, VoceaWebhookVerificationError } from "@vocea.app/sdk";

const app = express();

// Necesitas el cuerpo CRUDO: express.raw, no express.json.
app.post("/vocea", express.raw({ type: "application/json" }), (req, res) => {
  try {
    const event = verifyWebhook(req.body, req.headers, process.env.VOCEA_WEBHOOK_SECRET!);
    // Deduplica por event.id y responde 2xx en menos de 10 s.
    console.log(event.type, event.data);
    res.sendStatus(204);
  } catch (e) {
    if (e instanceof VoceaWebhookVerificationError) return res.sendStatus(400);
    throw e;
  }
});
```

`verifyWebhook(payload, headers, secret, { toleranceSeconds = 300, now })` comprueba la marca
`X-Vocea-Timestamp`, calcula `HMAC-SHA256(secreto, timestamp + "." + cuerpo)` y la compara en tiempo constante con
cada `v1=` de `X-Vocea-Signature` (durante una rotación llegan dos). `now` son segundos Unix, para pruebas.
Devuelve `{ id, type, created_at, workspace_id, data }`. También disponible como `vocea.webhooks.verify`.

Tipos de evento: `call.started`, `call.ended`, `call.analysis_ready`, `call.recording_ready`, `order.updated`,
`campaign.paused`, `campaign.completed`, `data.changed`, `callback.scheduled`, `webhook.test`.

## Opciones por petición

Todo método de red acepta, **como último argumento**, un objeto de opciones:

```ts
await vocea.speech.audios.get(id, { timeoutMs: 5_000, signal: AbortSignal.timeout(10_000), maxRetries: 0 });
await vocea.speech.audios.list({ page: 2, limit: 50 }, { timeoutMs: 5_000 }); // 1.º los filtros, 2.º las opciones
```

| Opción | Efecto |
|---|---|
| `timeoutMs` | Plazo de esa petición. |
| `signal` | `AbortSignal` que cancela la petición y la espera entre reintentos (lanza el `AbortError`). |
| `maxRetries` | Reintentos de esa llamada. |
| `idempotencyKey` | Solo en `calls.calls.create` y `calls.orders.create`. |

## Paginación

Cada API pagina a su manera y el SDK **no lo disfraza**: `list*` devuelve la página tal como llega. Además,
cada lista paginada tiene un iterador asíncrono (`listAll`, `listPublicAll`, `exploreAll`,
`listTranscriptionsAll`, `listTransactionsAll`) que recorre todas las páginas con el límite máximo de la ruta y
respeta los demás filtros:

```ts
for await (const audio of vocea.speech.audios.listAll()) { /* … */ }
for await (const call of vocea.calls.calls.listAll(workspaceId)) { /* … */ }
```

| Dónde | Modelo |
|---|---|
| Speech | `page` + `limit` → `{ items, total, page, limit }` |
| Cuenta (movimientos) | `page` + `page_size` → `{ items, page, page_size, total }` |
| Calls `calls.list` | `limit` + `offset` → `{ calls, total, limit, offset }` |
| Calls campañas, pedidos, rellamadas, notas | `cursor` + `limit` → `{ <lista>, next_cursor }` |

## Subidas y descargas

**Subida** (`stt.transcribe`, `voices.clone`, `imports.create`): un `Upload` es un `Blob`/`File`, un `Buffer`,
un `Uint8Array`, o `{ data, filename?, contentType? }`. Sin nombre se usa `"audio"`. El SDK guarda el cuerpo en
memoria antes de enviarlo para poder repetir el envío cuando es seguro.

**Descarga** (`audios.download`, `voices.sample`): devuelve la `Response` ya comprobada (`ok`); usa `.body`,
`.arrayBuffer()` o `.headers.get("content-type")`. El plazo cubre solo hasta las cabeceras. Si falla, el error
llega como cualquier otro.

## Reintentos e idempotencia

Intentos = `1 + maxRetries`. Espera: el `Retry-After` de la respuesta si lo hay; si no,
`min(8 s, 0,5 s × 2ⁿ) × aleatorio[0,5, 1,0)`. Un `Retry-After` mayor de **60 s** no se espera: se lanza el
error con `retryAfter`.

| Caso | ¿Reintenta? |
|---|---|
| Fallo **antes de enviar** (DNS, conexión rechazada) | Sí, cualquier método (y refresca el descubrimiento) |
| Timeout o corte **después de enviar** | Solo `GET`, `HEAD`, `PUT` y `POST` con `Idempotency-Key` |
| `429` con `Retry-After` | Sí, cualquier método |
| `429` sin `Retry-After` | No |
| `502`, `503`, `504` | Solo los métodos seguros. **Nunca** `503 SETTLEMENT_PENDING` de Speech |
| `409 idempotency_in_progress` | Sí |
| `500` y el resto de `4xx` | No |
| `DELETE` y `PATCH` tras enviar | No |

**Idempotencia.** Solo Calls acepta `Idempotency-Key` desde fuera con una clave (recordada 24 h):
`calls.calls.create` y `calls.orders.create`. El SDK genera un UUID v4 si no das una, lo mantiene **igual en
todos los reintentos** y lo devuelve junto a `replayed` (`true` si la respuesta es la repetición de una llamada
anterior). Speech (`generate`, `transcribe`, `clone`) no admite `Idempotency-Key`, por eso **no se reintenta
tras enviarse**: un timeout en `generate` te llega como `VoceaTimeoutError` y comprobar `audios.list()` antes de
repetir evita cobrar dos veces.

## Errores

```
VoceaError
├── VoceaConfigError                (opciones inválidas; sin red)
├── VoceaDiscoveryError             (documento ilegible, versión no soportada, cuenta inalcanzable sin copia)
├── VoceaProductUnavailableError    (product: el code no está en el descubrimiento)
├── VoceaConnectionError            (red; cause encadenada)
│   └── VoceaTimeoutError
├── VoceaWebhookVerificationError
└── VoceaAPIError                   (respuesta HTTP no 2xx)
    ├── BadRequestError             400, 422 y demás validaciones
    ├── AuthenticationError         401
    ├── PaymentRequiredError        402
    ├── PermissionDeniedError       403
    │   ├── InsufficientScopeError  code = insufficient_scope; requiredScope
    │   ├── ApiKeyNotAllowedError
    │   └── ProductNotEntitledError
    ├── NotFoundError               404
    ├── ConflictError               409
    ├── RateLimitError              429; retryAfter
    └── ServerError                 5xx
        └── ServiceUnavailableError 503
```

Los argumentos inválidos detectados sin red lanzan `TypeError`, no `VoceaError`. Una cancelación con
`signal` lanza el `AbortError` de la señal.

```ts
try {
  await vocea.speech.audios.generate({ … });
} catch (e) {
  if (e instanceof InsufficientScopeError) console.error(`a la clave le falta ${e.requiredScope}`);
  else if (e instanceof PaymentRequiredError) console.error(e.code);            // insufficient_balance…
  else if (e instanceof RateLimitError) console.error(`reintenta en ${e.retryAfter} s`);
  else if (e instanceof VoceaAPIError) console.error(e.toString());              // vocea: speech 404 audio_not_found: … [request_id=…]
  else throw e;
}
```

`VoceaAPIError` trae `status`, `code` (normalizado, en minúsculas), `rawCode` (tal como llegó:
`INSUFFICIENT_BALANCE`), `message`, `field`, `details` (`{}` si no vino), `product`, `requestId`
(`X-Request-Id`), `retryAfter` (segundos o `null`) y `body`. `toString()` da
`vocea: <producto> <estado> <código>: <mensaje> [(scope: …)] [request_id=…]`.

Las tres APIs hablan distinto y el SDK lo unifica. Casos que conviene distinguir:

| Caso | Cuenta | Speech | Calls |
|---|---|---|---|
| Clave inválida, revocada, caducada, o su creador dejó de ser owner/admin | `401 unauthenticated` | `401` (sin código) | `401 unauthenticated` |
| Muchas claves inválidas desde la misma IP | `429 rate_limited` en vez de 401 | — | — |
| La ruta no admite clave | `403 api_key_not_allowed` | `403 API_KEY_NOT_ALLOWED` | `403 api_key_not_allowed` |
| Falta el ámbito | `403 insufficient_scope` + `details.scope` | `403 INSUFFICIENT_SCOPE` | `403 insufficient_scope` |
| Organización sin el producto | (sus ámbitos dejan de valer) | `403 PRODUCT_NOT_ENTITLED` | `403 product_not_entitled` |
| Sin saldo / límite del producto / tope del espacio | — | `402 INSUFFICIENT_BALANCE` / `SPEND_LIMIT_REACHED` | `402 insufficient_balance` / `spend_limit_reached` / `workspace_limit_reached` |
| Límite de peticiones | `429` + `Retry-After` | `429` | `429` + `Retry-After` |
| La cuenta no responde al producto | — | `503 AUTH_UNAVAILABLE`, `WALLET_UNAVAILABLE` | `503 platform_unavailable` |
| Cobro sin confirmar | — | `503 SETTLEMENT_PENDING` (no repetir; se resuelve solo) | — |

Speech responde `ORGANIZATION_NOT_FOUND` con **403** (`PermissionDeniedError`); la cuenta, con 404. Los `400` de
validación de Speech no dicen qué campo falla.

## Puerta genérica (`vocea.request`)

Llega a **cualquier** producto que publique el descubrimiento, sin esperar a una versión nueva del SDK, con la
misma autenticación, reintentos y errores. Todos los métodos de `account`, `speech` y `calls` se implementan
sobre esta misma función.

```ts
const creatives = await vocea.request<{ items: unknown[] }>("speech", "GET", "/creatives", { query: { limit: 10 } });
await vocea.request("calls", "POST", "/workspaces/…/agents", { json: { name: "x", voice_id: "…" } });
```

`product` es el `code` del descubrimiento (`"account"` apunta a la base de la cuenta); `path` es relativo a la
base y empieza por `/`. Opciones: `query`, `json`, `form` (un `FormData`), `headers`, `idempotencyKey`,
`timeoutMs`, `signal`, `maxRetries`. Devuelve el JSON decodificado (`undefined` en `204`).

## Ámbitos de la clave

`Scopes` trae las constantes (`Scopes.SpeechRead`…); las claves se crean en la web.

| Ámbito | Para qué |
|---|---|
| `account:wallet.read` | `account.wallet.*` |
| `account:billing.write` | `account.billing.createCheckout` (y que el creador sea `owner`) |
| `speech:read` | listas y lecturas de Speech, `audios.download`, `voices.sample`, `models.list`, `providers`, `countries` |
| `speech:generate` | `audios.generate`, `audios.delete` |
| `speech:transcribe` | `stt.transcribe`, `stt.deleteTranscription` |
| `speech:voices.write` | `voices.clone`, `update*`, `toggleFavorite`, `voices.delete` |
| `calls:read` | lecturas de Calls (espacios, agentes, llamadas, campañas, pedidos, rellamadas…) |
| `calls:write` | crear, editar, borrar, iniciar o cancelar en Calls |
| `calls:transcripts.read` | contenido de las llamadas, variables y notas de pedidos, `notes.*`, `note` de las rellamadas |

`account.me`, `calls.dataDeclaration`, `speech.models.get/languages/liteLanguages/config` y
`account.billing.listPackages` no exigen un ámbito concreto.

## Desarrollo y pruebas

```sh
pnpm install
pnpm run typecheck && pnpm run lint
pnpm test                # vitest, sin red (necesita Node 22.12+)
pnpm run test:coverage   # umbral del 95 %
pnpm run verify:dist     # construye y prueba el paquete: CJS, ESM, tipos, sin dependencias
pnpm run build           # tsup → dist/ (CJS + ESM + .d.ts)
```

La CI corre todo en Node 22 y ejecuta además el `dist` construido (`scripts/verify-dist.sh --no-build`) en Node
18, 20 y 22.

**e2e contra la API real** (solo a demanda, nunca en CI; sin `VOCEA_API_KEY` se salta entera): copia `.env.example` a
`.env`, rellena las claves de una **organización de prueba** y ejecuta `pnpm test:e2e`. Lo que gasta saldo (`VOCEA_E2E_SPEND=1`), la
llamada real (`VOCEA_E2E_CALL_TO`) y el checkout (`VOCEA_E2E_CHECKOUT=1`) son opcionales y explícitos.

## Cambios

### 1.2.0

- Calidad **Expressive** (proveedor `fishaudio`) para voces del catálogo, clonadas y generación de audio. La
  emoción se escribe en el texto, entre corchetes; no tiene parámetros avanzados.
- `SpeechProvider.name` y `.label` incluyen `"fishaudio"` y `"Expressive"`.

### 1.1.0

- **Se retira `calls.calls.getRecording`**, con su tipo de respuesta y la constante de ámbito `Scopes.CallsRecordingsRead`. Las grabaciones de llamadas
  solo se escuchan desde la web: las claves de API ya no dan acceso a ellas.
- Con una versión 1.0.0, esa llamada responde ahora `403` (`api_key_not_allowed`).
- Las claves que tenían ese permiso siguen funcionando con los demás.
- Los datos sobre la grabación que devuelven las llamadas y los espacios de trabajo, y el aviso
  `call.recording_ready`, no cambian.

## Migración de 0.x a 1.0

**Qué cambia y por qué.** Desde la cuenta global de Vocea, la identidad, el saldo y los pagos son de la
**organización**, y las claves son **de organización con ámbitos**. Las claves personales de 0.x **ya no
funcionan**. Crea una clave nueva en la web de la cuenta (Organización → Claves de API) con los ámbitos que
necesites.

| 0.x | 1.0 |
|---|---|
| `new VoceaClient({ apiKey, baseUrl })` | `new VoceaClient({ apiKey, accountUrl })`. `baseUrl` desaparece: los hosts salen del [descubrimiento](#cómo-encuentra-los-servidores-descubrimiento). |
| `auth.*` (register, login, verify, forgot, reset, logout) | No existe: se hace en la web de la cuenta. |
| `users.me()` | `account.me()` |
| `users.update`, `users.deleteAccount`, `users.apiKeyStatus/createApiKey/deleteApiKey` | No existen con clave (web de la cuenta). |
| `users.balance()` | `account.wallet.get()` (`available_usd`, cadena) |
| `balance.listPackages()` | `account.billing.listPackages()` |
| `balance.checkout(package_id, success_url)` | `account.billing.createCheckout({ packageId, successUrl })` (necesita `account:billing.write` y que quien creó la clave sea owner) |
| `balance.listTransactions(...)` | `account.wallet.listTransactions(...)` (`pageSize`, tipos nuevos, importes en cadena) |
| `balance.referrals*` | No existe con clave (panel de afiliado en la web). |
| `audios.*`, `stt.*`, `voices.*`, `models.*` | `speech.audios.*`, `speech.stt.*`, `speech.voices.*`, `speech.models.*` |
| `audios.playUrl(id)` | `audio.audioUrl` de la respuesta |
| `voices.favorite(id)` | `speech.voices.toggleFavorite(id)` |
| `voices.update(id, name)` | `speech.voices.update(id, { name })` |
| `stt.transcribe(audio, language)` | `speech.stt.transcribe(audio, { language })` |
| `voices.earnings(id)`, `voices.requestPublic(id)` | Ya no existen en la API. |
| — | `speech.providers.list()`, `speech.countries.*`, `speech.voices.explore()`, `speech.voices.updateProviders()` (nuevos) |
| — | `calls.*` (nuevo) y `verifyWebhook` |
| `VoceaError` con `statusCode`/`errorCode` | `VoceaAPIError` y subclases con `status`, `code` (minúsculas, normalizado), `rawCode`, `details`, `requestId` |
| Un solo tipo de error para todo | Jerarquía: [`InsufficientScopeError`, `PaymentRequiredError`, `RateLimitError`…](#errores) |
| Tipos `Voice`, `Audio`, `User`… | Con prefijo de producto: `SpeechVoice`, `SpeechAudio`, `AccountMe`, `CallsAgent`… |

Ejemplo de 1.0:

```ts
import { VoceaClient } from "@vocea.app/sdk";
const vocea = new VoceaClient();                       // lee VOCEA_API_KEY
const { available_usd } = await vocea.account.wallet.get();
const audio = await vocea.speech.audios.generate({ text: "Hola", language_code: "es", voice_id });
```

## Licencia

MIT
