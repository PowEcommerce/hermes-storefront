# @hermesecommerce/storefront

SDK TypeScript de la **Storefront API v2 de Pow/Hermes** para construir
storefronts headless (estilo `@shopify/storefront-api-client`): catálogo,
carrito, cuenta del comprador, checkout hosteado, reseñas y webhooks.

- Cero dependencias en runtime: `fetch` y WebCrypto nativos. Anda en Node 18+,
  Cloudflare Workers, Vercel Edge, Deno, Bun y el navegador.
- Caché por tags con purga por webhook (`storefront/revalidate`), y un
  subpath `@hermesecommerce/storefront/next` que lo deja andando en Next.js (Next es
  peerDependency **opcional**: el core no lo necesita).
- ESM + CJS + `.d.ts`.
- Tipos generados desde la OpenAPI 3.1 ([`openapi.yaml`](https://github.com/PowEcommerce/hermes-storefront/blob/main/packages/storefront/openapi.yaml))
  con `openapi-typescript`, más métodos agrupados y tipados a mano encima.
- Referencia completa de la API: [guía para agencias](https://github.com/PowEcommerce/hermes-storefront/blob/main/docs/guia-agencias.md)
  y la [OpenAPI](https://github.com/PowEcommerce/hermes-storefront/blob/main/packages/storefront/openapi.yaml).

## Instalación

```bash
npm i @hermesecommerce/storefront
```

## Quickstart

El mismo flujo de la guía: config → productos → carrito → checkout hosteado →
webhook.

```ts
import { createStorefrontClient, verifyWebhook, isHermesApiError } from '@hermesecommerce/storefront';

// En tu SERVIDOR (SSR, route handler, BFF). El psk_ nunca va al navegador.
// Las variables HERMES_* las escribe `hermes link` (CLI @hermesecommerce/cli).
const pow = createStorefrontClient({
  tenant: process.env.HERMES_TENANT,               // X-Client-ID (p. ej. 'tu-marca')
  publicToken: process.env.HERMES_PUBLIC_TOKEN!,   // pst_… → X-Storefront-Token
  privateToken: process.env.HERMES_PRIVATE_TOKEN,  // psk_… → X-Storefront-Private-Token (opcional)
  // La API de Hermes ya viene por defecto: no hace falta pasar `apiUrl`.
});

// 1. Config de la marca (cacheala unos minutos)
const config = await pow.config.get();

// 2. Listado y ficha
const { items, total, items_per_page } = await pow.catalog.products({ page_number: 1, price: '1' });
const remeras = await pow.catalog.products({ category: 'remeras', multisizes: ['S', 'M'] });
const ficha = await pow.catalog.product('remera-basica');

// 3. Carrito: el primer addLine (sin token) lo crea y devuelve el crt_.
//    Guardalo en una cookie httpOnly de tu dominio (dura 30 días).
const { cartToken } = await pow.cart.addLine(null, { variant_id: 12345, quantity: 1 });
const cart = await pow.cart.get(cartToken);

// 4. Checkout hosteado: crear la sesión (token PÚBLICO) y redirigir a `url`.
//    return_url / cancel_url son opcionales: en localhost no las mandes y la
//    compra termina en la confirmación del checkout de la marca.
const session = await pow.checkoutSessions.create({
  cart_token: cartToken!,
  return_url: 'https://tienda.agencia.com/gracias',
  cancel_url: 'https://tienda.agencia.com/carrito',
});
// → 303 a session.url

// 5. En /gracias: el estado REAL del pago, server-side con el token PRIVADO
const estado = await pow.checkoutSessions.get(session.id);
// estado.status: 'open' | 'completed' | 'expired'
// estado.payment_status: 'paid' | 'pending' | 'failed' | 'canceled' | null

// 6. Webhook checkout/completed
export async function POST(req: Request) {
  const r = await verifyWebhook({
    rawBody: await req.text(), // el cuerpo CRUDO
    signatureHeader: req.headers.get('x-webhook-signature'),
    secret: process.env.HERMES_WEBHOOK_SECRET!,
  });
  if (!r.ok) return new Response(r.message, { status: 401 });
  // Deduplicá por r.event.id (los reintentos traen el mismo) y contestá 2xx rápido.
  return new Response(null, { status: 200 });
}
```

Ejemplo mínimo con Next.js App Router: [`examples/next-app-router/`](https://github.com/PowEcommerce/hermes-storefront/tree/main/packages/storefront/examples/next-app-router).
Tienda completa lista para usar (home, PLP, PDP, carrito, checkout, cuenta):
el starter [`starter/`](https://github.com/PowEcommerce/hermes-storefront/tree/main/starter) (`npm create @hermesecommerce/store`).

## Tokens

| Opción | Header | Dónde |
|---|---|---|
| `tenant` | `X-Client-ID` | En todos los pedidos. Con token, el token manda. |
| `publicToken` (`pst_…`) | `X-Storefront-Token` | Todos los métodos salvo los privados. Puede ir al navegador. |
| `privateToken` (`psk_…`) | `X-Storefront-Private-Token` | `checkoutSessions.get`, `webhooks.*` y, si está, `roulette.spin` (con `X-Visitor-IP`). En esos pedidos va **sólo** el privado (nunca los dos juntos). |

- Crear un cliente con `privateToken` en el navegador (`typeof window !== 'undefined'`)
  tira `HermesConfigError`. Para el front, creá otro cliente sólo con `publicToken`.
- Un `psk_` pegado en `publicToken` (o al revés) tira al crear el cliente.

El cliente **no guarda estado del comprador**: el token del carrito y la sesión
del comprador se pasan en cada llamada (un mismo cliente en tu servidor atiende
a muchos compradores).

## API

### `config`
| Método | Endpoint |
|---|---|
| `config.get()` | `GET /api/v2/storefront/config` |
| `config.apps()` | `GET /api/v2/storefront/apps` |
| `config.appEnabled(slug)` → `boolean` | `GET /api/v2/storefront/apps` (instalada **y** prendida; nunca tira: ante un error, `false`) |
| `config.sizeAdvisors()` | `GET /api/v2/storefront/size-advisors` |

### `catalog`
| Método | Endpoint |
|---|---|
| `catalog.products(query?)` | `GET /api/v2/products` · con `{ category: slug }` → `GET /api/v2/products/category/{slug}` |
| `catalog.product(slug, { variant_id?, with_option_pictures? }?)` | `GET /api/v2/items/{id}` |
| `catalog.filters(query?)` | `GET /api/v2/products/filters` |
| `catalog.categories()` | `GET /api/v2/categories/header` |
| `catalog.search(q, query?)` | `GET /api/v2/search` |
| `catalog.suggest(q, { limit? }?)` | `GET /api/v2/search/suggest` |
| `catalog.searchEnabled()` → `boolean` | ¿Tiene prendido el buscador inteligente (app `buscador-inteligente`)? Nunca tira |
| `catalog.searchConfig()` | `GET /api/v2/search/config` (panel antes de tipear) |
| `catalog.searchEvents({ events }, { headers: { 'X-Forwarded-For': ip } })` | `POST /api/v2/search/events` (desde tu servidor) |
| `catalog.bySkus(skus)` | `GET /api/v2/items?skus=a,b,c` (tarjetas en el orden pedido; hasta 100 SKUs) |
| `catalog.related(id)` / `catalog.look(id)` | `GET /api/v2/items/{id}/related` · `/look` |
| `catalog.changeVariant(id, groupedPropertyIds)` | `GET /api/v2/items/{id}/change_variant` |
| `catalog.updateVariant(id, optionIds)` | `GET /api/v2/items/{id}/update_variant` |

`query` acepta los filtros de la PLP (`page_number`, `q`, `multicolors`,
`multisizes`, `multicategories`, `min_and_max_price: { min, max }`,
`discount_ranges`, `price: '1' | '-1'`, `views`, `new`…) y cualquier propiedad
de la marca por nombre (`{ Material: 'Algodón' }`). Las listas se pueden pasar
como array (se mandan separadas por coma).

### Buscador inteligente (`@hermesecommerce/storefront/search`)

Con la app `buscador-inteligente` prendida en la marca, usá
`catalog.search` / `catalog.suggest` / `catalog.searchConfig`; sin ella,
`catalog.products({ q })`. La medición (búsquedas, clics, carrito y compras)
la manda el navegador a una ruta de tu tienda, que la reenvía con la IP del
comprador:

```ts
// app/api/hermes/search-events/route.ts
import { createSearchEventsRoute } from '@hermesecommerce/storefront/next';
export const POST = createSearchEventsRoute({ client: hermes }); // siempre 202

// client components
import { trackSearch, trackSearchClick, trackSearchAddToCart, trackSearchPurchase } from '@hermesecommerce/storefront/search';
```

| Export | Qué hace |
|---|---|
| `trackSearch({ term, origin, results_count, attribution_token, shown_products })` | Evento `search` (página o panel) |
| `trackSearchClick({ key, pg_id, position, attribution_token, origin, term })` | `detail-page-view` + guarda la atribución con `key` (el slug) |
| `trackSearchAddToCart({ key, variant_id, quantity, revenue_cents })` | `add-to-cart` si el producto vino de una búsqueda (devuelve si midió) |
| `trackSearchPurchase({ order_id })` | `purchase-complete` de lo agregado desde búsquedas (idempotente por orden) |
| `sendSearchEvents(events, { endpoint? })` | Envío crudo (`sendBeacon` / `fetch` `keepalive`) |
| `createSearchEventsRoute({ client })` | Route Handler que reenvía a `POST /api/v2/search/events` con `X-Forwarded-For` |
| `isAppEnabled(apps, slug)`, `searchEventsBatch(body)`, `clientIpFrom(headers)`, `SEARCH_APP_SLUG` | Helpers puros |

Las funciones del navegador y la ruta **nunca tiran**. El endpoint por
defecto de los `track*` es `/api/hermes/search-events` (`SEARCH_EVENTS_ROUTE`).
Todo esto también sale de `@hermesecommerce/storefront`; el subpath `/search`
es el liviano para client components.

### Go Personal (`@hermesecommerce/storefront/gopersonal`)

Con la app `gopersonal` prendida en la marca, `config.get()` trae
`gopersonal: { sdk_enabled, client_id, push_enabled }` (nunca el token; el
cambio de config purga el tag `settings`). `goPersonalFrom(config)` lo
convierte en `{ sdkEnabled, clientId, pushEnabled }` (todo apagado sin la app).

```ts
// client component en el layout (sólo si sdkEnabled): carga el SDK sin bloquear el render
import { loadGoPersonal, goPersonalPage, goPersonalContextFor, consumeGoPersonalIdentity } from '@hermesecommerce/storefront/gopersonal';
useEffect(() => loadGoPersonal(clientId), [clientId]);
useEffect(() => {
  consumeGoPersonalIdentity();
  goPersonalPage(goPersonalContextFor(pathname, ROUTES)); // ROUTES: las funciones con las que armás los links (desde la 0.8.0)
}, [pathname, q]); // q = useSearchParams().get('q'): otra búsqueda es otra vista

// app/gp-firebase.js/route.ts — el service worker de push en la raíz del dominio
import { createGoPersonalServiceWorkerRoute } from '@hermesecommerce/storefront/next';
export const dynamic = 'force-dynamic';
export const GET = createGoPersonalServiceWorkerRoute({ client: hermes }); // 404 con el push apagado
```

| Export | Llamada a Go Personal (`window.gsSDK`) |
|---|---|
| `loadGoPersonal(clientId)` | `<script async src="https://sdk.gopersonal.ai/gs-sdk.js">` + `new GSSDK.default(clientId, { provider: 'Custom', singlePage: true })` |
| `goPersonalPage(goPersonalContextFor(pathname, ROUTES))` | `getContentByContext('home' \| 'category' \| 'search' \| 'checkout' \| 'unknown', …)` |
| `trackGoPersonalProductView(productId)` | `getContentByContext('product_detail', { product_id })` + `addInteraction({ event: 'view', item })` |
| `trackGoPersonalAddToCart({ productId, quantity, price })` | `addInteraction({ event: 'cart', item, quantity, price })` |
| `trackGoPersonalRemoveFromCart(…)` / `trackGoPersonalQuantityChange({ productId, from, to, price })` | `remove-cart` (o `cart`) con la diferencia |
| `trackGoPersonalCart(goPersonalCartLines(cart.items))` | `getContentByContext('cart', { cart_items })` + `updateState({ cart })`, o `clean-cart` si está vacío. Con `{ page: false }`, sólo el estado |
| `trackGoPersonalPurchase({ transactionId })` | `addInteractionState('cart', { transactionId })` (idempotente por orden) |
| `goPersonalLogin({ customerId, email })` / `goPersonalLogout()` | `login(id, { email, param_updateCartFromCustomer: true })` / `logout()` |
| `goPersonalIdentityCookie(…)` + `consumeGoPersonalIdentity()` | Login/logout hechos en una Server Action: cookie corta que aplica la próxima página |

**Una llamada de contenido por vista.** Cada `getContentByContext` borra lo que
mostró el anterior, así que:

- Pasale tus rutas a `goPersonalContextFor`: `{ product, category, search, cart,
  checkout }`. `product` y `category` son la función que arma el link
  (``(slug) => `/${slug}/p` ``) o el prefijo (`'/productos/'`). Sin rutas reconoce
  las de los templates: `/productos/` y `/categorias/`, y también en singular.
  **Hasta la 0.7.0** sólo acepta prefijos, y sin rutas reconoce sólo las
  singulares: ahí pasale `{ product: ROUTES.product(''), category: ROUTES.category('') }`.
- En la ficha y en el carrito devuelve `null`: ahí la llamada la hacen
  `trackGoPersonalProductView` y `trackGoPersonalCart`.
- Si la dirección no dice qué página es (productos y categorías en la raíz),
  que lo diga la página: `goPersonalPage({ pageType: 'category', category: slug })`.
  `unknown` espera un momento y no sale si la página dijo cuál es.
- Al cambiar una línea con el carrito abierto: `trackGoPersonalCart(lineas, { page: false })`.
- Si se navega antes de que cargue el SDK, sale sólo el contenido de la última página.

`item` es el id del producto de Hermes (el mismo `id` del catálogo que lee Go
Personal) y `price`, el precio unitario en pesos. Lo que se llama antes de que
el SDK cargue queda en una cola y sale apenas carga; sin `loadGoPersonal` (la
app apagada) no sale nada. Las funciones del navegador y la ruta **nunca
tiran**. La intención de salida (pop-ups) la maneja el SDK de Go Personal.

La ruta de `/gp-firebase.js` no le pide el archivo a Go Personal en cada
request: lo guarda en memoria y, en Cloudflare Workers, en la Cache API del
colo, un día (`ttlSeconds`); contesta `application/javascript` con
`Cache-Control: public, max-age=3600, s-maxage=86400`.

### Google Tag Manager (`@hermesecommerce/storefront/gtm`)

El contenedor lo carga Pow en la config de la marca (`checkout.config.gtm`, el
mismo del checkout). `gtmFrom` dice qué cargar (null sin contenedor) y
`gtmScript` da el texto del `<script>` inline para el principio del `<body>`:

```tsx
import { gtmFrom, gtmScript } from '@hermesecommerce/storefront/gtm';

// Sin el catch, `next build` falla si la API no contesta.
const config = await hermes.config.get().catch(() => null);
const gtm = gtmFrom(config, { hosted: Boolean(process.env.HERMES_ENVIRONMENT) });
{gtm && <script id="gtm" dangerouslySetInnerHTML={{ __html: gtmScript(gtm, { skipPaths: ['/home/preview'] }) }} />}
```

| | |
|---|---|
| `hosted: true` (hosting de Hermes) | Se pide por la tienda (`/gtg/`, Google Tag Gateway). Si falla, a Google |
| `hosted: false` | Directo a `googletagmanager.com` |
| Cuándo | Con el primer gesto, o a los 10 s. Con `gclid`, `gbraid`, `wbraid`, `fbclid` o `utm_…` en la URL, sin esperar el gesto. En `/checkout`, enseguida |
| Dónde no | `localhost` y `*.hermescdn.app` (salvo con `?gtm_debug=1`) y las rutas de `skipPaths` |

Montado dos veces carga una sola. Sin `<noscript>` (sin JavaScript no se mide).
Si el `<script>` lleva `nonce`, GTM se carga con el mismo.

**Los eventos de ecommerce** los empuja la tienda. Los `gtm…From` arman el evento
con lo que devolvió la API (en el servidor o en el navegador) y `trackGtm` lo
empuja en el navegador. Ninguno tira: sin datos devuelven `null`, y `trackGtm`
devuelve `false` si no hay contenedor o si la medición falla.

| | |
|---|---|
| `gtmViewItemListFrom(items, { brand, list, startIndex? })` | `view_item_list`. En la búsqueda, `list: GTM_SEARCH_LIST` |
| `gtmSearchFrom(term)` | `search`, para la página de resultados. Lleva el término tal cual |
| `gtmSelectItemFrom(viewItemList, variantId)` | `select_item`, con la lista y la posición de ese listado |
| `gtmViewItemFrom(product, { brand, category?, variant?, optionId? })` | `view_item` |
| `gtmSizeGuideFrom(viewItem)` | `click_tabla_talle` (se abrió la guía de talles), con el producto del `view_item` de esa ficha |
| `gtmAddToCartFrom(added, { list? }?)` | `add_to_cart`, con la respuesta de `cart.addLine` |
| `gtmRemoveFromCartFrom(line, units)` | `remove_from_cart` |
| `gtmViewCartFrom(cart)` / `gtmBeginCheckoutFrom(cart)` | `view_cart` / `begin_checkout`, con el descuento repartido entre los productos |
| `gtmPurchaseFrom(session)` | `purchase` de una checkout session, o null si no está paga. `value` sin envío y con productos; si la sesión no trae `items`, el total del pedido |
| `trackGtm(event)` | Lo empuja. Cuándo hacerlo una sola vez lo decide la tienda |
| `trackGtmSearch(search)` | Lo empuja una vez por búsqueda: volver de una ficha o pasar de página no lo repite |
| `trackGtmPurchase(purchase)` | Lo empuja una sola vez por pedido, aunque se recargue la página |
| `watchGtmSizeGuide(viewItem)` | Mide sola cada vez que se abre la guía de talles, y devuelve la función que deja de escuchar: ver abajo |
| `gtmBrandFrom(tenant)` | El `brand` de los eventos (`item_brand`) |

**La guía de talles** (desde la 0.8.0). En la ficha, con el mismo `view_item`:

```tsx
useEffect(() => watchGtmSizeGuide(viewItem), [viewItem]);
```

Reconoce la solapa (`<details><summary>`) titulada «Guía de talles» o «Tabla de
talles», sin mirar acentos ni mayúsculas (la misma regla está en
`isSizeGuideTitle(title)`). A un botón propio, o a una solapa con otro título,
ponele el atributo `data-guia-de-talles`. Cuenta cada apertura, no el cierre: en
un botón que abre y cierra, usá `aria-expanded`. **Si tu tienda ya mandaba
`click_tabla_talle` a mano, dejá uno solo de los dos.**

### Barra de carga y clicks (`@hermesecommerce/storefront/navigation`)

Para tiendas con Next.js (App Router, 15.3 o más nuevo). Las que crea
`npm create @hermesecommerce/store` desde la 0.6.0 ya lo traen puesto.

| | |
|---|---|
| `<NavigationProgress />` | Barra fina arriba de todo mientras carga la página siguiente. Aparece sólo si tarda más de 120 ms (`delay`) y se va cuando la página llega, falla o se cancela. `enabled` y `color`: ver abajo |
| `navigationProgressFrom(config)` | Lo que la marca eligió en Hermes (`storefront/config`) → las props `enabled` y `color`. Se importa de `@hermesecommerce/storefront`, para usarlo en el servidor |
| `<LinkClickGuard />` | Que mover unos píxeles el mouse al tocar un link o su foto no pierda el click: el navegador lo toma como un arrastre. No toca la selección de texto ni tus `draggable="true"` |
| `onRouterTransitionStart` | El aviso de Next de que empezó una navegación. Sin él, la barra no aparece |

**Sumarlo a una tienda ya creada**, con el SDK 0.6.0 o más nuevo
(`npm install @hermesecommerce/storefront@latest`):

1. `instrumentation-client.ts`, en la raíz (al lado de `next.config.ts`; con
   carpeta `src/`, adentro de `src/`):

   ```ts
   export { onRouterTransitionStart } from '@hermesecommerce/storefront/navigation';
   ```

   Si ya exportás tu propia `onRouterTransitionStart`, llamá a ésta desde adentro.

2. En `app/layout.tsx`, adentro del `<body>` (después de Google Tag Manager, si lo tenés):

   ```tsx
   import { LinkClickGuard, NavigationProgress } from '@hermesecommerce/storefront/navigation';

   <NavigationProgress />
   <LinkClickGuard />
   ```

3. En `app/globals.css`, el color y la protección del click. **La regla
   `-webkit-user-drag` no es opcional**: en Safari, `<LinkClickGuard />` solo no
   alcanza (las fotos pierden el click desde 5 px), y en Chrome protege desde
   antes de que cargue el JavaScript. Firefox no la tiene: ahí alcanza el componente.

   ```css
   :root {
     --navigation-progress-color: #111;
   }

   a[href]:not([draggable='true']),
   a[href] img:not([draggable='true']) {
     -webkit-user-drag: none;
   }
   ```

**Que la marca la maneje desde Hermes** (SDK 0.7.0 o más nuevo). En Hermes se
prende, se apaga y se le elige el color por cliente. Las tiendas que crea el
generador desde la 0.7.0 ya lo toman; en una que ya tenés, pasale al componente lo
que dice la config que el layout ya lee (no suma pedidos):

```tsx
import { navigationProgressFrom } from '@hermesecommerce/storefront';

const barra = navigationProgressFrom(await pow.config.get().catch(() => null));

<NavigationProgress {...barra} />
```

Sin dato, o con la config caída, queda prendida. Un cambio en Hermes llega con la
purga del tag `settings`.

**El color**, en orden: `color` (el que eligió la marca), `--navigation-progress-color`
y, sin la variable, el del texto. Decide tu código: sin esas props, `<NavigationProgress />`
no mira Hermes y queda como en la 0.6.0; con `enabled={barra.enabled}` solo, la marca
la prende y la apaga pero el color es siempre el tuyo.
**Para sacar la barra**, borrá `<NavigationProgress />` y el
`instrumentation-client.ts`; `<LinkClickGuard />` anda solo.

La barra sigue al router de Next: `<Link>`, `router.push`, atrás y adelante. Un
`<a>` común o un formulario recargan la página entera, y ahí avisa el navegador.
No agrega estilos inline al HTML, así que anda con una CSP con nonce.

### Fotos (`@hermesecommerce/storefront/fotos`)

El CDN de Hermes achica las fotos y elige el formato (AVIF o WebP). Los tamaños
son una **lista cerrada**: cada combinación de foto, ancho y calidad se factura una
vez por mes, así que no se pide un ancho, se dice para qué es la foto.

| Uso | Anchos | Calidad |
|---|---|---|
| `miniatura` | 128, 256, 360, 480 | 78 |
| `tarjeta` | 360, 480, 664 | 78 |
| `ficha` | 880, 1080, 1440 | 85 |
| `banner` | 768, 1080, 1440, 2000, 2880 | 85 |

```tsx
import { fotoProps, fotoSrc, fotoSrcSet } from '@hermesecommerce/storefront/fotos';

// `sizes`: lo que mide la caja en la pantalla.
<img {...fotoProps(p.image_url, 'tarjeta', '(min-width: 768px) 25vw, 50vw')} alt={p.title} loading="lazy" />

<source media="(max-width: 767px)" srcSet={fotoSrcSet(b.mobile_image, 'banner')} sizes="100vw" />
<video poster={fotoSrc(b.image, 'banner')} />
```

| | |
|---|---|
| `fotoProps(src, uso, sizes, anchoOriginal?)` | `{ src, srcSet, sizes }` para un `<img>` |
| `fotoSrcSet(src, uso, anchoOriginal?)` | El `srcSet`, o `undefined` si el CDN no la puede achicar |
| `fotoSrc(src, uso, anchoOriginal?)` | Una sola dirección |
| `fotoOriginal(src)` | El archivo original de una foto achicada |
| `respaldarFotos()` | En el navegador: si el CDN no puede achicar una foto, muestra la original. Llamalo una vez, en un `useEffect` del layout. No alcanza al `poster` de un video ni a un fondo de CSS: el navegador no avisa si fallan |
| `esperarSegundaFoto(img, pedir)` | En el navegador: cuándo pedir la foto del hover de una tarjeta. Llama a `pedir` cuando ya bajaron las que se ven, o al pasar el mouse; en una pantalla táctil, nunca. Desde la 0.9.0 |
| `TAMANOS_DE_FOTO` | La lista, de sólo lectura |

- Sólo achica JPG, PNG y WebP de `https://*.powcdn.com`. Otro sitio, un SVG, un GIF
  o una que ya viene achicada vuelven tal cual.
- `anchoOriginal` es lo que mide el archivo, si lo sabés: el CDN no agranda, y los
  anchos que lo pasan serían los mismos bytes cobrados de nuevo.

**Que no se escape ninguna** (desde la 0.9.0). Una foto sin achicar se ve igual y pesa
varias veces más. Con esto en `eslint.config.mjs`, `<img src={p.image}>` es un error que
dice qué usar; también un `poster`, un `url(…)`, un ancho a mano o `next/image`:

```js
import { reglasDeFotos } from '@hermesecommerce/storefront/eslint';

export default defineConfig([...nextVitals, ...nextTs, reglasDeFotos]);
```

- Las escritas en el código (`src="/logo.svg"`), las importadas y las de una lista o un
  mapa del mismo archivo (`ICONOS[tipo]`) no se tocan. La que sale de otra variable va con
  `fotoProps` aunque sea de otro sitio: vuelve como está.
- Si envolvés `fotoProps` en una función tuya, sumala:
  `{ ...reglasDeFotos, rules: { 'hermes/foto-achicada': ['error', { funciones: ['miFoto'] }] } }`.
- Sin TypeScript, un uso que no existe cae en el más parecido: nunca en un ancho nuevo.

### `content` (page blocks, landings, estáticas)
| Método | Endpoint | Tags |
|---|---|---|
| `content.home({ pbType? }?)` | `GET /api/v2/home/page_blocks` | `home-page-blocks` (60 s) |
| `content.landings()` | `GET /api/v2/landings` | `landings` |
| `content.landing(slug)` | `GET /api/v2/landings/{slug}` (`null` si es 404; otro error se tira) | `landings`, `landing-<slug>` |
| `content.instagram()` | `GET /api/v2/home/instagram` | — (1 h) |
| `content.staticContents()` / `content.staticContent(path)` | `GET /api/v2/static_contents[/{path}]` (`null` si es 404) | `static-contents`, `static-content-<path>` |

Los bloques vienen tipados como unión discriminada por `type`
(`PageBlock`, `PageBlockOf<'PageBlock::Banner'>`). Antes de dibujarlos,
pasalos por los helpers puros (también en `@hermesecommerce/storefront/content`,
sin nada de Node, para client components):

```ts
import { normalizePageBlocks, collectPageSkus, matchSkuRecords, resolveHref } from '@hermesecommerce/storefront';

const { sections, blocks } = normalizePageBlocks(await pow.content.home(), {
  brandHosts: ['www.mimarca.com.ar'],              // links absolutos a la marca → relativos
  routes: { category: (s) => `/categoria/${s}`, product: (s) => `/producto/${s}` }, // rutas del sitio viejo
});
// Un solo pedido con TODOS los SKUs de los carruseles de la página:
const { records } = await pow.catalog.bySkus(collectPageSkus(blocks));
// y en cada SkuCarousel: matchSkuRecords(records, parseSkuCsv(block.sku_carousel))
```

- `normalizePageBlocks` descarta los `null`, los no vigentes y los
  `RandomBannerButton`, saca secciones vacías, numera (`order` 1..n: sólo el
  1 carga su imagen con prioridad), pone el ancho en columnas de 12 (`span:
  { xs, md }`, de `bootstrap_class`), resuelve `href`/`second_href`/`items[].href`
  y decodifica el `&amp;` de los embeds de YouTube. El HTML de `RichText.body`
  **no** se toca: sanitizalo en tu servidor y resolvé sus links después.
- `resolveHref(href, { brandHosts, routes })` → `{ href, external } | null`:
  `www.x.com` → `https://…`, host propio → ruta, `/categorias/x` → `routes.category`,
  `javascript:` → `null`.

### `cart` (token `crt_…` en `X-Cart-Token`)
| Método | Endpoint |
|---|---|
| `cart.get(cartToken?)` | `GET /api/v2/cart` (vacío si no hay token o venció) |
| `cart.addLine(cartToken \| null, { variant_id, quantity?, include_cart?, gift_product? })` → `{ data, cartToken }` | `POST /api/v2/cart/add` |
| `cart.updateLine(cartToken, lineId, quantity)` | `PATCH /api/v2/cart/items/{id}` |
| `cart.removeLine(cartToken, lineId)` | `DELETE /api/v2/cart/items/{id}` |
| `cart.applyCoupon(cartToken, code)` / `cart.removeCoupon(cartToken)` | `POST /api/v2/cart/apply_coupon` · `/remove_coupon` |
| `cart.applyPromotion(cartToken, promotionId)` | `POST /api/v2/cart/apply_promotion` |
| `cart.recommended(cartToken?)` | `GET /api/v2/cart/recommended` |
| `cart.giftProducts(cartToken?)` | `GET /api/v2/cart/gift_products` (app «Productos para regalar»: sólo si el carrito trae `gift_products_base_cents`; se agregan con `gift_product: true`) |

### `account` (comprador: `X-Customer-Token` / `X-Customer-Refresh`)
Los métodos de login devuelven `{ data, session }`, con
`session = { accessToken, refreshToken, refreshMaxAge }` sacada de los headers
de respuesta (o `null`). Guardalos en cookies httpOnly. Pasá `{ cartToken }`
para que el carrito quede asociado a la cuenta.

| Método | Endpoint |
|---|---|
| `account.login({ email, password }, { cartToken? }?)` | `POST /api/v2/users/sign_in` |
| `account.register(body, { cartToken? }?)` | `POST /api/v2/users/sign_up` |
| `account.sendCode(email)` / `account.verifyCode({ email, code }, { cartToken? }?)` | `POST /api/v2/users/send_code` · `/verify_code` |
| `account.google({ credential }, { cartToken? }?)` | `POST /api/v2/users/google` |
| `account.refresh(refreshToken)` → `{ data, session }` | `POST /api/v2/users/refresh` (rotativo; 409 = otro pedido ya rotó) |
| `account.logout({ accessToken?, refreshToken? })` | `DELETE /api/v2/users/sign_out` |
| `account.me(accessToken?)` | `GET /api/v2/users/me` (nunca 401) |
| `account.exists(email)` | `GET /api/v2/users/exists` |
| `account.orders(accessToken, { page?, per? }?)` / `account.order(accessToken, id)` / `account.cancelOrder(accessToken, id)` | `/api/v2/users/orders…` |
| `account.addresses / createAddress / updateAddress / deleteAddress / setDefaultAddress` | `/api/v2/users/addresses…` |
| `account.updateProfile(accessToken, body)` / `account.updatePassword(accessToken, body)` | `PUT /api/v2/users/profile` · `/password` |

### `checkoutSessions`
| Método | Token | Endpoint |
|---|---|---|
| `checkoutSessions.create({ cart_token, return_url?, cancel_url? })` | público | `POST /api/v2/checkout_sessions` |
| `checkoutSessions.get(id)` | **privado** | `GET /api/v2/checkout_sessions/{id}` |

### `reviews` (app Reseñas; con la app apagada, 404)
`reviews.list(slug, query?)`, `reviews.photos(slug, query?)`,
`reviews.form({ product_id } | { token })`, `reviews.create(body)`,
`reviews.confirmPhotos(id, body)`, `reviews.unsubscribeStatus(token)`,
`reviews.unsubscribe(token)`.

### `webhooks` (token **privado**, scope `webhooks:manage`)
`webhooks.list()`, `webhooks.create({ event: 'checkout/completed' | 'storefront/revalidate', url })`
(el `secret` vuelve UNA vez), `webhooks.delete(id)`,
`webhooks.rotateSecret(id)`, `webhooks.test(id)`.

### `roulette` (app Ruleta de premios)
| Método | Token | Endpoint |
|---|---|---|
| `roulette.config()` | público (tag `settings`) | `GET /api/v2/storefront/roulette` |
| `roulette.view({ device?, path? })` | público; nunca tira | `POST /api/v2/storefront/roulette/views` |
| `roulette.spin(body, { visitorIp })` | **privado** si lo configuraste; si no, público | `POST /api/v2/storefront/roulette/spin` |

Girá **desde tu servidor** (route handler / server action) y pasá la IP de
quien juega en `visitorIp` (en un Worker de Cloudflare,
`request.headers.get('cf-connecting-ip')`). Con `privateToken` el giro va
con el privado y `X-Visitor-IP`, y la API aplica el tope de cupones por
visitante; sin privado (o en el navegador) va con el público, sin IP, y la
ruleta anda igual pero sin ese tope. Si el privado está revocado (401),
reintenta una vez con el público (el 401 corta antes del sorteo).

```ts
// app/api/ruleta/spin/route.ts
export async function POST(req: Request) {
  const body = await req.json();
  const r = await pow.roulette.spin(
    { email: body.email, device_token: body.device_token, accepts_marketing: body.accepts_marketing },
    { visitorIp: req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') },
  );
  return Response.json(r);
}
```

En el hosting de Hermes el privado ya está en el worker como
`HERMES_PRIVATE_TOKEN` (lo pone y lo rota Hermes en cada deploy): sólo
pasalo a `createStorefrontClient({ privateToken: process.env.HERMES_PRIVATE_TOKEN })`
en el cliente del servidor.

### Cualquier otro endpoint: `api`
Cliente tipado genérico sobre los 94 paths de la spec (settings, home, landings,
checkout propio, geo, locales…):

```ts
const { data, response } = await pow.api.GET('/api/v2/settings/footer');
const { data: estado } = await pow.api.GET('/api/v2/checkout', {
  // headers de comprador/carrito van en `headers`
  headers: { 'X-Cart-Token': cartToken },
});
await pow.api.POST('/api/v2/checkout/payment/offline', {
  body: { /* PagoOffline */ },
  headers: { 'X-Cart-Token': cartToken, 'X-Idempotency-Key': crypto.randomUUID() },
});
```

`path`, `query` y `body` salen tipados de la spec; `auth: 'private'` para usar el `psk_`.

### Opciones por pedido
Todos los métodos aceptan un último argumento `RequestOptions`:

```ts
await pow.catalog.products({ page_number: 1 }, {
  signal: AbortSignal.timeout(5000),
  headers: { 'X-Forwarded-For': ipDelComprador }, // login/registro desde tu servidor
  fetchOptions: { next: { revalidate: 60 } },      // caché de Next.js (o usá @hermesecommerce/storefront/next)
});
```

## Errores

Todas las respuestas no-2xx tiran `HermesApiError`, sin importar el formato que
use cada módulo de la API (`{ error }`, `{ errors: [] }`, `{ errors: { campo: [] } }`,
`{ success: false, message }` del carrito, `{ ok: false, error }` del checkout,
`{ status: 'error', message }` del login, `field_errors` de reseñas):

```ts
try {
  await pow.cart.applyCoupon(cartToken, 'BIENVENIDA10');
} catch (e) {
  if (isHermesApiError(e)) {
    e.status;     // 422
    e.code;       // 'validation' | 'unauthorized' | 'rate_limited' | 'not_found' | …
    e.message;    // mensajes unidos con ' · '
    e.errors;     // ['Cupón inválido']
    e.body;       // la respuesta cruda
    e.retryAfter; // segundos (429)
    e.requestId;  // en los 500: pasáselo a Pow
  }
}
```

Errores de red: `HermesApiError` con `status: 0` y `code: 'network_error'`.
Errores de configuración (token mal puesto, `psk_` en el navegador, falta un
token): `HermesConfigError`.

## Webhooks

`verifyWebhook({ rawBody, signatureHeader, secret, toleranceSec = 300 })`:

- HMAC-SHA256 del cuerpo **crudo** con el secreto (`whsec_…`), header
  `X-Webhook-Signature: sha256=<hex>`, comparación en tiempo constante
  (`crypto.subtle.verify`).
- Chequea el `timestamp` del cuerpo (±`toleranceSec`, default 5 min).
- Nunca tira por una firma mala: devuelve `{ ok: true, event }` o
  `{ ok: false, reason, message }` con `reason` ∈ `missing_signature`,
  `malformed_signature`, `invalid_signature`, `invalid_body`,
  `timestamp_out_of_range`.
- La idempotencia queda de tu lado: guardá `event.id` (= `X-Webhook-Id`).

## Caché y purga

Cada GET cacheable de la spec declara `x-cache-tags` (plantillas: `product-{id}`,
`category-{slug}`, `settings`…) y `x-cache-ttl` (`short` = 60 s, `long` = 3600 s,
`none` = no cachear). Son **los mismos nombres** que Pow purga: cuando algo
cambia, el webhook `storefront/revalidate` trae
`{ event, id, timestamp, tags: [{ tag, mode: 'soft' | 'hard' }] }` (agrupado
cada ~10 s; hasta 500 tags por evento).

- `soft` (default): marcá el tag stale y regeneralo atrás (stale-while-revalidate).
- `hard`: algo dejó de existir (categoría borrada u oculta, landing despublicada
  o borrada): expiralo ya, sin servir la copia vieja.
- El TTL es la red de seguridad por si una purga se pierde.

### Tags de cada método

```ts
pow.catalog.product.cacheTags('remera-lisa');          // ['product', 'product-remera-lisa']
pow.catalog.products.cacheTags({ category: 'sale' });  // ['products', 'category-sale']
cacheTagsFor('Landings_show', { slug: 'hot-sale' });   // ['landings', 'landing-hot-sale']
cacheInfoFor('GET', '/api/v2/items/{id}', { id: 'x' }); // { operationId, tags, ttl, revalidate }
```

La respuesta de cada método no cambia: los tags se piden aparte, con los
mismos argumentos. `CACHE_OPERATIONS` tiene la tabla completa (generada de la spec).

### Next.js (App Router): `@hermesecommerce/storefront/next`

```ts
// lib/pow.ts — cada GET sale con next: { tags, revalidate } automáticamente
import { createStorefrontClient } from '@hermesecommerce/storefront/next';
export const pow = createStorefrontClient({
  tenant: process.env.HERMES_TENANT,
  publicToken: process.env.HERMES_PUBLIC_TOKEN!,
});

// app/api/hermes/revalidate/route.ts — verifica la firma y purga cada tag
import { createRevalidateRoute } from '@hermesecommerce/storefront/next';
export const POST = createRevalidateRoute({ secret: process.env.HERMES_REVALIDATE_SECRET });
```

Suscribite una vez (server-side, token privado):

```ts
const { webhook_subscription } = await pow.webhooks.create({
  event: 'storefront/revalidate',
  url: 'https://tienda.agencia.com/api/hermes/revalidate',
});
// guardá webhook_subscription.secret en HERMES_REVALIDATE_SECRET
```

- Purga: Next 16+ → `soft` = `revalidateTag(tag, 'max')`, `hard` =
  `revalidateTag(tag, { expire: 0 })`. (`updateTag` sería el hard nativo pero
  sólo anda en Server Actions, no en una Route Handler.) En Next 14/15
  `revalidateTag` ignora el perfil y siempre expira: los dos modos son `hard`.
- TTL propio: `createStorefrontClient({ ..., nextCache: { ttl: { short: 30 } } })`.
- Un pedido puntual sin caché: `{ fetchOptions: { cache: 'no-store' } }` (si
  pasás `cache` o `next` en `fetchOptions`, mandan los tuyos).
- Las operaciones `none` (datos del comprador, stock en vivo) salen con
  `cache: 'no-store'`; carrito, checkout y cuenta no llevan nada (Next 15+ no
  cachea `fetch` por defecto).
- `onTags` en `createRevalidateRoute` para purgar además tu CDN.

### Caché en el hosting de Hermes: `@hermesecommerce/storefront/opennext`

```ts
// open-next.config.ts
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import { hermesCache } from '@hermesecommerce/storefront/opennext';
export default defineCloudflareConfig(hermesCache());
```

Con `hermes deploy` no hay que crear ni configurar nada: el hosting pone el
binding `HERMES_CACHE`. Fuera del hosting (`hermes preview`, otro proveedor) no
guarda nada y la tienda anda igual.

- **Páginas estáticas** (ISR): se guardan por deploy. Una versión nueva, un
  rollback y cada preview arrancan de cero.
- **Purga**: `soft` sirve la copia anterior y la rearma por detrás, sin esperar
  una visita; `hard` la vence. Llega a todas las copias en unos 10 segundos.
  `createRevalidateRoute` purga en el hosting antes de contestar: si no puede,
  contesta 500 y Hermes reintenta.
- **Con la API caída** se sigue sirviendo la última copia buena: una página
  armada con un error de red, un 429 o un 5xx no la reemplaza.
- **Si el hosting no contesta**, lo espera una sola visita: las demás siguen sin
  caché hasta que vuelva.
- **La ficha** (`/productos/<slug>`) lee la URL y por eso es dinámica: el hosting
  guarda una copia por URL, 60 segundos y hasta 10 minutos más mientras se
  rearma, si la página lo pide con este header en `next.config.ts`:

  ```
  Hermes-CDN-Cache-Control: public
  ```

  Sólo si es igual para todos: se arma sin las cookies ni los headers de la
  visita. Nunca se guarda una respuesta con `Set-Cookie`, `private`, `no-store`,
  un `Vary` propio, un error o más de 2 MB, ni una armada con la API fallando
  (`components/MarcaDeFalla.tsx` de los templates, que va en el layout). Los
  parámetros con los que puede cambiar son `color`, `talle`, `variant_id` y
  `main_property_id`; con otro que no sea de medición, va derecho a la tienda.

  `x-hermes-cache: HIT | STALE | MISS | COALESCED` dice cómo salió.

### Otros frameworks

```ts
import { handleRevalidateWebhook } from '@hermesecommerce/storefront';

const r = await handleRevalidateWebhook({
  rawBody,                                           // cuerpo CRUDO
  signatureHeader: req.headers['x-webhook-signature'],
  secret: process.env.HERMES_REVALIDATE_SECRET!,
  onTags: async (tags) => {
    for (const { tag, mode } of tags) await miCache.purgar(tag, { inmediato: mode === 'hard' });
  },
});
res.status(r.status).json(r.body); // 200 ok · 401 firma · 400 timestamp · 500 si onTags tiró (Pow reintenta)
```

`webhook/test` se contesta 200 sin purgar, así el botón de prueba anda contra la misma URL.

## Desarrollo

```bash
cd packages/storefront
npm ci
npm run generate          # regenera src/generated/schema.d.ts y src/generated/cache.ts desde la OpenAPI
npm run check:generated   # falla si el generado está desactualizado (lo corre CI y npm test)
npm run typecheck
npm test                  # vitest
npm run build             # tsup → dist/ (ESM + CJS + d.ts)
npm run smoke:dist        # prueba el dist/ buildeado (CI la corre también en Node 18)

# Smoke opcional contra una API real (sólo GET de config y productos):
STOREFRONT_SMOKE=1 HERMES_SMOKE_API_URL=https://… HERMES_SMOKE_TENANT=tu-marca HERMES_SMOKE_PST=pst_… npm run test:smoke
```

Cuando cambia la API: un PR que trae la `openapi.yaml` nueva y corre
`npm run generate` acá (ver [`CONTRIBUTING.md`](https://github.com/PowEcommerce/hermes-storefront/blob/main/CONTRIBUTING.md)). El CI
falla si la spec y lo generado quedaron desfasados.
