# Changelog de @hermesecommerce/create-store

## 0.11.0

- **Una foto sin achicar no pasa el lint**: `<img src={p.image}>` es un error que
  dice qué usar. Para sumarlo a una tienda ya creada: `@hermesecommerce/storefront`
  0.9 y `reglasDeFotos` en `eslint.config.mjs`.
- El logo de la marca y las fotos pegadas en un texto del backoffice también salen
  achicados del CDN (`lib/sanitize.ts`).
- La segunda foto de la tarjeta, la del hover, ya no se baja en celular; en compu
  espera a que bajen las que se ven (`components/SegundaFoto.tsx`).

## 0.10.0

- Las tiendas nuevas nacen con **caché en el hosting**: las páginas estáticas se
  sirven sin rearmarlas y se purgan solas cuando la marca cambia algo; de la
  ficha se guarda una copia por URL durante un minuto. Para sumarla a una tienda
  ya creada: `@hermesecommerce/storefront` 0.8 y, del template,
  `open-next.config.ts`, el header de `RUTAS_IGUALES_PARA_TODOS`
  (`lib/security-headers.ts`) y `components/MarcaDeFalla.tsx` en el layout.
- **Las categorías y `/info` son estáticas** (ISR), como la home y las landings: se
  arman en la primera visita y se renuevan con la purga. Las direcciones, el
  canonical y los filtros sin JavaScript no cambian: con filtros u orden en la URL,
  el middleware se la da a `app/categorias-con-filtros`, que la arma en cada visita;
  también si se mudó y la visita trae los parámetros de una campaña, para no perderlos.
- **Productos para regalar** en el carrito: con la app prendida, ofrece los que
  cargó la marca (`lib/para-regalar.ts`). El ítem gratis de una promoción se ve con
  la cantidad fija, sin −/+ ni «Quitar».
- **Las fotos salen achicadas del CDN de Hermes**, en los tamaños fijos de la
  plataforma, en lugar de los archivos originales: se dice para qué es cada una
  (`miniatura`, `tarjeta`, `ficha` o `banner`) y no se inventan anchos. Lo que mide
  cada caja está en `lib/fotos.ts`; si el CDN no puede achicar una, se muestra la
  original (`components/RespaldoDeFotos.tsx`), y `test/fotos.test.ts` no deja escribir
  un tamaño a mano ni usar `next/image`. Para sumarlo a una tienda ya creada:
  `@hermesecommerce/storefront` 0.8, esos tres archivos y `fotoProps` en cada `<img>`.
- Las tiendas nuevas traen **`AGENTS.md`**, la guía para programar con un agente.
- **Go Personal: un pedido de contenido por vista**, también al buscar otra cosa
  desde los resultados; el carrito pide el suyo al abrirse y después sólo
  actualiza el estado (`components/GoPersonal.tsx`).
- **La guía de talles se mide sola**: con un contenedor de Google Tag Manager, abrir
  la solapa «Guía de talles» de la ficha manda `click_tabla_talle` con ese producto.
  Para sumarlo a una tienda ya creada: `@hermesecommerce/storefront` 0.8 y la línea
  de `watchGtmSizeGuide` en `components/Medir.tsx`. A un botón propio, ponele
  `data-guia-de-talles`.
- Los **6 segundos** de cada lectura cubren también el cuerpo de la respuesta, no
  sólo el comienzo.
- Si no se pudo saber qué filtros tiene una categoría, la página da error en vez de
  mostrar todos los productos como si no se hubiera filtrado.
- **Buscador inteligente**: si no se pudo buscar, el panel lo dice en vez de mostrar
  que no hay resultados, y no se mide como una búsqueda vacía
  (`/api/buscador/sugerencias` contesta 503).
- **Ingreso**: el mensaje de error es siempre el mismo con un dato mal, y los errores
  de la cuenta van al log sin el contenido de la respuesta (`app/cuenta/actions.ts`
  y `detalleSinDatos` en `lib/errors.ts`). Conviene copiarlo a una tienda ya creada.
- Un link a un teléfono o a un mail se abre en el lugar, no en otra pestaña.
- Una dirección de producto que la API rechaza (`/productos/<script>`) es un 404, y
  un espacio de más en la de una categoría redirige a la buena.

## 0.9.0

Las tiendas nuevas (demo y skeleton) nacen con:

- **SEO**: canonical, título, descripción y Open Graph por página
  (`lib/seo.ts`), JSON-LD (`lib/jsonld.ts`), `robots.txt` y sitemaps. Cargá el
  dominio definitivo antes de salir:
  `hermes env set CANONICAL_HOST=https://www.mimarca.com.ar`.
- **Una URL por página, en plural**: `/categorias/<slug>` y `/productos/<slug>`,
  las que arma Hermes en mails, feeds y buscador. Las singulares, la barra final
  y `?page=2` van con un 308 a la definitiva; las páginas del listado son
  `/categorias/<slug>/pagina/2` (`middleware.ts`, `lib/urls.ts`). Los slugs con
  mayúsculas, acentos, ñ o espacios se piden como están; si en mayúsculas no
  existe, prueba en minúsculas y redirige.
- **Redirecciones** de la app «Redirecciones» de Hermes (301 y 410) para las URLs
  que ya no existen (`lib/redirecciones.ts`).
- **Topes de tiempo**: ninguna página espera más de 6 segundos una lectura de la
  API. Un corte da un error que no se guarda, nunca un «no existe»
  (`lib/hermes.ts`).
- **Landings** que se arman en la primera visita (una que falle no frena el
  deploy) y, si se despublican con un destino, redirigen ahí.
- **Fotos con medidas**: las de los bloques reservan su lugar y la página no
  salta cuando llegan (`lib/medidas.ts`).
- **Categorías con bloques** arriba y abajo de los productos, texto, preguntas
  frecuentes y la vista previa del editor (`/categoria/preview`).
- **Links que arman el carrito** (`/carrito/armar?items=501:1`) y los de recuperar
  un carrito o un pedido (`lib/carrito-por-link.ts`).
- El bloque **«Shop the Look»**.
- La descripción del producto se dibuja como HTML, sanitizada, y Go Personal
  reconoce las rutas de la tienda.
- Skeleton: las páginas del backoffice, en `/info/<path>`.

Una tienda ya creada queda igual hasta que copies esos archivos. Si venís de
`/producto` y `/categoria`, renombrá las carpetas de `app/` y cambiá `ROUTES` en
`lib/links.ts` junto con el `middleware.ts`.

## 0.8.0

- Templates (demo y skeleton): la tienda dibuja **«Armá tu bloque»**
  (`PageBlock::Canvas`), en la home, las landings y la vista previa del editor:
  slides con títulos, textos, botones, fotos, videos, productos y cuentas
  regresivas en una grilla libre (`components/blocks/CanvasBlock.tsx` y
  `lib/canvas.ts`). Se ajusta a tu diseño con las variables `--canvas-*` de
  `app/globals.css`. El JS y el CSS del bloque se bajan sólo donde está.
- Templates (demo y skeleton): la vista previa le avisa al editor qué bloques
  dibuja la tienda (`PREVIEW_READY`), y el editor ofrece sólo ésos.
- Una tienda ya creada queda igual hasta que copies esos archivos: README del
  template, «Page blocks».

## 0.7.0

- Las tiendas nuevas piden `@hermesecommerce/storefront@^0.7.0`
  (`navigationProgressFrom`).
- Templates (demo y skeleton): la **barra de carga** se prende, se apaga y cambia
  de color desde Hermes, por cliente (`lib/navigation-progress.ts`). Si la marca no
  eligió un color, sigue `--navigation-progress-color` de `app/globals.css`.
- Una tienda ya creada queda igual hasta que lo sumes: README de
  `@hermesecommerce/storefront`, «Barra de carga y clicks».

## 0.6.0

- Las tiendas nuevas piden `@hermesecommerce/storefront@^0.6.0` (subpath
  `/navigation`).
- Templates (demo y skeleton): **barra de carga al navegar**. Aparece arriba de
  todo si la página siguiente tarda más de 120 ms y se va cuando llega, falla o
  se cancela (`instrumentation-client.ts` y `<NavigationProgress />` en el
  layout). Color: `--navigation-progress-color` en `app/globals.css`.
- Templates (demo y skeleton): **no se pierden clicks**. Mover unos píxeles el
  mouse al tocar un link o su foto empezaba a arrastrarlo y el navegador
  cancelaba el click (`<LinkClickGuard />` y `-webkit-user-drag` en
  `app/globals.css`).
- Para sumarlo a una tienda ya creada: README de `@hermesecommerce/storefront`,
  «Barra de carga y clicks».

## 0.5.0

- Las tiendas nuevas piden `@hermesecommerce/storefront@^0.5.0` (Google Tag
  Manager, Go Personal, ruleta y los tipos al día con la API).
- Templates (demo y skeleton): **Google Tag Manager** con el contenedor que la
  marca tiene cargado en Hermes (`components/GoogleTagManager.tsx`). Se baja con
  el primer gesto, así que no pesa en la primera carga. En el hosting de Hermes
  se pide por el dominio de la tienda (Google Tag Gateway). La CSP suma los hosts
  de Google. Sin contenedor: nada cambia.
  `/checkout/vuelta` manda la compra (`purchase`), una sola vez y sólo con el
  pago acreditado.
- Templates (demo y skeleton): **Go Personal** (app `gopersonal` del App Store
  de Hermes).
  - Con la app prendida y el client id cargado: el layout carga el SDK de Go
    Personal sin bloquear el render (`components/GoPersonal.tsx`) y le manda
    las páginas (home, categorías, búsqueda, checkout), la vista de producto,
    el agregado al carrito, los cambios de cantidad, el carrito abierto, la
    compra (vuelta del checkout) y el login/registro/logout.
  - Con el push prendido: `/gp-firebase.js` (el service worker de Go Personal
    en la raíz del dominio, `app/gp-firebase.js/route.ts`); apagado, 404.
  - La CSP suma `https://*.gopersonal.ai`, `https://*.goshops.ai` y lo de Firebase para el opt-in de push.
  - Sin la app: nada cambia (no se carga ningún script).
- `/api/buscador/sugerencias`: la respuesta vacía lleva `understood: null`
  (la API ahora lo devuelve siempre).

## 0.4.0

- Las tiendas nuevas piden `@hermesecommerce/storefront@^0.2.0` (buscador
  inteligente) y `@hermesecommerce/cli@^0.3.2` (la preview dice cuándo vence;
  además alinea el test de versiones, que fallaba en main desde cli 0.3.2).
- Templates (demo y skeleton): **buscador inteligente** (app
  `buscador-inteligente` del App Store de Hermes).
  - Con la app prendida: panel con autocompletar en el header (lo más buscado
    y categorías destacadas antes de tipear; términos con lo tipeado
    resaltado, categorías y hasta 5 productos mientras se tipea; respeta las
    redirecciones del backoffice), `/buscar` con el buscador nuevo y la
    medición de búsquedas, clics, agregados al carrito y compras
    (`app/api/hermes/search-events`, `app/api/buscador/sugerencias`).
  - Sin la app (o apagada): `/buscar` busca con el listado
    (`catalog.products({ q })`) y el header queda como antes.

## 0.3.1

- Las tiendas nuevas piden `@hermesecommerce/cli@^0.3.1` (sin la URL de la
  API en la salida ni en el `.env`) y `@hermesecommerce/storefront@^0.1.1`
  (README y tipos sin la URL de la API).
- Templates (demo y skeleton): `.env.example` sin `HERMES_API_URL` (opcional:
  el SDK ya trae la API por defecto); la CSP toma la API de `DEFAULT_API_URL`
  del SDK (misma CSP que antes); README sin la URL de la API.

## 0.3.0

- Las tiendas nuevas piden `@hermesecommerce/cli@^0.3.0` (link sin preguntar
  el nombre del proyecto, `hermes create` sin caché vieja de npx, aviso de
  Node).
- Sin rangos en `npx`: con `--no-install --link`, `hermes link` corre con la
  CLI de **versión exacta** que pide el template
  (`npx --yes --prefer-online @hermesecommerce/cli@0.3.0 link`), y para usar
  la CLI fuera de la tienda sugiere
  `npx --prefer-online @hermesecommerce/cli@latest <comando>` (o
  `npm install -g @hermesecommerce/cli@latest`). Con `@^0`, npx reusaba una
  copia vieja de su caché.
- Avisa (sin cortar) si la versión de Node no es una de las que soportan las
  dependencias del template: «Estás con Node 23.7.0; recomendamos Node 22 LTS
  (o 20/24)». Si lo corre `hermes create`, el aviso sale una sola vez.
- Templates (demo y skeleton):
  - **`/home/preview`**: la vista previa del editor de inicio del admin de
    Hermes (antes daba 404). Dibuja los bloques de la home para el `pb_type`
    pedido y, con `home_version_token`, la versión en borrador (con un cartel
    que lo avisa). Dinámica y sin caché, `noindex`, con el puente de
    `postMessage` del editor (resaltar / elegir bloques).
  - Sólo esa ruta se deja embeber, y sólo desde `https://hermes.pow.la` y
    `https://admin.pow.la` (`frame-ancestors` obligatorio, sin
    `X-Frame-Options`). El resto de la tienda sigue sin dejarse embeber.
  - Home de ejemplo: en `hermes dev` muestra un aviso discreto («Esta es la
    home de ejemplo: cargá la tuya desde el admin (Contenido › Página de
    inicio)»); en producción, no.
  - `engines.node`: `^20.9.0 || ^22.0.0 || >=24.0.0`.

## 0.2.0

- Template demo con diseño completo (`--template demo|skeleton`, demo por
  defecto).

## 0.1.1

- La tienda generada instala con npm 10 (`.npmrc` con `legacy-peer-deps`).

## 0.1.0

- Primera versión.
