# Guía para agencias: storefront headless sobre Pow

Esta guía es para equipos que construyen el storefront de una marca de Pow con
su propio front (Next.js, Hydrogen-style, Astro, una app móvil…) sobre nuestra
API. Pow pone el catálogo, el carrito, la cuenta del comprador, el checkout y
los pagos; vos ponés la experiencia.

- **Referencia completa (OpenAPI 3.1):** en este repo,
  [`packages/storefront/openapi.yaml`](../packages/storefront/openapi.yaml) (la API también la sirve en
  `GET /api/v2/openapi.json`). Abrila con lo que uses (Redocly, Scalar,
  Swagger UI, Postman, Insomnia) o generá un cliente tipado
  (`npx openapi-typescript https://raw.githubusercontent.com/PowEcommerce/hermes-storefront/main/packages/storefront/openapi.yaml -o pow.d.ts`).
- **SDK TypeScript:** [`@hermesecommerce/storefront`](../packages/storefront) — cliente tipado (Node 18+, Workers,
  Edge, navegador), errores normalizados, `verifyWebhook` y caché por tags
  con purga (`@hermesecommerce/storefront/next` para Next.js).
- **URL de la API:** con el SDK, el starter y la CLI no la configurás: ya la
  traen. Si llamás a la API a mano (curl, otro lenguaje), te la pasamos junto
  con el acceso; en los ejemplos de abajo es `https://<api-de-hermes>`.

---

## Quickstart con el starter (5 minutos)

La forma más rápida: una tienda Next.js completa (home, categorías con filtros,
ficha con talles y stock, búsqueda, carrito con cupón, checkout hosteado,
cuenta del comprador y purga de caché) que ya se ve con los colores y la
fuente de la marca. Es el equivalente al "Skeleton" de Shopify Hydrogen:
[`starter/`](../starter).

```bash
npm install -g @hermesecommerce/cli    # 1. una sola vez por máquina (como `@shopify/cli`)
hermes create mi-marca                 # 2. = npm create @hermesecommerce/store mi-marca
                                       #    (--template skeleton: lo mínimo; default demo, la tienda de ejemplo)
cd mi-marca                            # 3.
hermes login                           # 4. tu usuario del backoffice (una vez por máquina)
hermes link                            # 5. elegís la marca → su proyecto + tokens HERMES_* en .env
hermes dev                             # 6. http://localhost:3000 con los datos de la marca
hermes deploy                          # 7. publicar en el hosting de Hermes
hermes domains add www.mi-marca.com    # 8. tu dominio (o desde el admin: Configuración → Dominios)
```

La tienda trae la CLI como devDependency (como el template de Hydrogen trae
`@shopify/cli`): la versión queda fija por proyecto y el CI la usa sin
instalar nada. Si tu `hermes` global es de otra versión, avisa y corre la del
proyecto. **Sin instalar nada global** también anda: `npm create
@hermesecommerce/store mi-marca` y, dentro de la tienda, `npm run hermes -- login`,
`npm run hermes -- link`, `npm run dev`, `npm run deploy` y `npm run hermes -- domains add …`.
Fuera de un proyecto: `npx --prefer-online @hermesecommerce/cli@latest <comando>` (con un rango como `@^0`, npx reusa la copia vieja que tenga en caché; `--prefer-online` + `` lo obliga a preguntarle a npm), o instalala global con `npm i -g @hermesecommerce/cli@latest`.

> **Ojo:** El comando se llama `hermes`, pero el paquete es `@hermesecommerce/cli`. No instales el paquete `hermes` de npm: es de un tercero.
> Nunca uses `npx hermes`.

- `hermes dev` verifica el link y los tokens, instala dependencias si faltan
  y levanta el server con las `HERMES_*` inyectadas; `hermes preview` hace el
  build de producción y lo sirve en local. Ver
  [la CLI](../packages/cli/README.md).
- **Deploy:** `hermes deploy` publica la tienda en el hosting de Hermes (el
  Cloudflare de Pow, si el plan de la marca lo incluye) y `hermes domains add`
  conecta tu dominio: ver [Deploy en Hermes](#deploy-en-hermes). También
  podés usar cualquier hosting de Next.js (Vercel, Cloudflare con OpenNext):
  cargá las `HERMES_*` en el proyecto, linkeá con `--domain tu-dominio.com`
  (a dónde vuelve el checkout) y `--revalidate-url
  https://tu-dominio.com/api/hermes/revalidate` (purga). Hosteada en Hermes,
  el checkout de la marca queda en tu mismo dominio
  (`www.<tu-dominio>/checkout/...`); con el front afuera, podés sumarle
  `checkout.<tu-dominio>` (`hermes domains add --checkout-subdomain`).
- **Node:** 22 LTS (o 20/24). Con otra versión (p. ej. 23) la instalación
  tira `EBADENGINE` de vitest/eslint: `hermes create`, `dev`, `preview` y
  `deploy` te avisan (sin cortar nada).
- **La home la carga la marca** en el admin (Contenido › Página de inicio).
  Mientras no tenga bloques, la tienda muestra una home de ejemplo (en
  `hermes dev` con un aviso que lo dice). La **vista previa del editor** de
  ese admin abre la ruta `/home/preview` de tu tienda en un iframe: el
  template la trae (los mismos bloques que la home, sin caché, con la versión
  en borrador si el admin manda `home_version_token`), y es la única ruta que
  se deja embeber, sólo desde el admin de Hermes. Ver el README del starter.
- Después: dominio propio y remitente de los mails de la marca (con Pow).

Qué trae cada página, cómo maneja tokens y caché, y qué queda afuera: el
[README del starter](../starter/README.md). Si preferís arrancar de cero
con tu framework, seguí con el quickstart de abajo.

### Barra de carga al navegar

Las tiendas creadas con el generador desde la 0.6.0 muestran una barra fina
arriba de todo cuando la página siguiente tarda, y no pierden el click si el
mouse se mueve apenas al tocar un link. Desde la 0.7.0 la marca
la prende, la apaga y le elige el color en Hermes; si no eligió uno, el color es
`--navigation-progress-color`, en `app/globals.css`. Cómo sacarla, y cómo sumarla
a una tienda que ya tenés:
[README del SDK](../packages/storefront/README.md), «Barra de carga y clicks».

### Las fotos, en tamaños fijos

Las tiendas nuevas piden las fotos ya achicadas al CDN de Hermes, en AVIF o WebP.
Los tamaños son los mismos para todas y **no se pueden agregar otros**: cada
combinación de foto, ancho y calidad se factura una vez por mes. En el código se
dice para qué es la foto (`miniatura`, `tarjeta`, `ficha` o `banner`) y el
navegador elige según la pantalla:
[README del SDK](../packages/storefront/README.md), «Fotos».

Una foto que se escapa (`<img src={p.image}>`) es un error de `npm run lint`, que dice
qué usar.

**En una tienda que ya tenés**: `npm i @hermesecommerce/storefront@latest`, sumá
`reglasDeFotos`, de `@hermesecommerce/storefront/eslint`, a tu `eslint.config.mjs` y
corré `npm run lint`. La primera vez va a marcar todo lo que hoy baja la foto original.
Se arregla así:

| Lo que marca | Cómo queda |
|---|---|
| `<img src={p.image}>`, con o sin `srcSet` | `<img {...fotoProps(p.image, 'tarjeta', '25vw')}>`: el tercero es cuánto ocupa en la pantalla (`sizes`) |
| `<source srcSet={foto}>` | `srcSet={fotoSrcSet(foto, 'banner') ?? foto}`, con su `sizes` |
| `poster={poster}`, `url(${foto})`, `new Image().src = foto` | `fotoSrc(foto, 'banner')` |
| `next/image` o un ancho escrito (`/cdn-cgi/image/width=…`) | `fotoProps`, con la dirección original |
| `<img {...props}>` en un componente tuyo | que reciba la foto y llame a `fotoProps` adentro |

La regla mira un archivo por vez. Si la dirección ya viene achicada de otro lado (un
`poster` que armó el servidor, por ejemplo), la marca igual: envolvela con
`fotoSrc(poster, 'banner')`, que sobre una ya achicada no le hace nada. Lo mismo con un
ícono que llega por props: las funciones devuelven como está lo que no es del CDN. No
marca los archivos de la tienda escritos en el código, importados o en una lista del
mismo archivo.

---

## Deploy en Hermes

Como Shopify Oxygen: la tienda corre en el Cloudflare de Pow y vos **no
necesitás cuenta ni token de Cloudflare**. La CLI hace el build en tu
máquina, lo sube a la API de Hermes y Hermes lo publica. Disponible si el
plan de la marca incluye el hosting (si no, la CLI te lo dice: pedíselo a
Pow). Por ahora, proyectos Next.js (el starter ya viene listo).

```bash
hermes deploy                       # build + publicación en producción
#  ✔ Deploy #12 en el aire
#    URL: https://mi-tienda--mi-marca.hermescdn.app
hermes deploy --preview             # preview de tu branch de git (no toca producción)
#    URL: https://feat-home--mi-tienda--mi-marca.hermescdn.app
hermes deployments                  # historial
hermes rollback 11                  # volver a la versión del deploy #11
```

- **Build**: `@opennextjs/cloudflare build` + `wrangler deploy --dry-run`
  (sólo empaqueta: no habla con Cloudflare). Si tu proyecto no tiene
  `open-next.config.ts` / `wrangler.jsonc`, la CLI los crea; si faltan
  `@opennextjs/cloudflare` y `wrangler`, te ofrece instalarlos
  (devDependencies; `--yes` en CI).
- **Tokens de la tienda**: la tienda publicada usa los tokens **del
  proyecto**, que emite y guarda Hermes (no los de tu `.env`, que son tuyos
  de desarrollo). Van como **secretos** del worker, nunca en texto plano ni
  compilados en el código; el build usa el token público de la tienda. Si
  la tienda tiene `/api/hermes/revalidate` (el starter la trae), Hermes
  también crea y mantiene el webhook de revalidación con su secreto. La CLI
  construye con los `.env*` apartados (OpenNext los compilaría) y aborta si
  encuentra tus secretos en el worker. Las demás variables del `.env` llegan
  al build, no al runtime: para el runtime (y para que CI no dependa de un
  `.env`) usá [`hermes env`](#variables-de-entorno). El dominio del deploy se
  suma solo a los dominios del token público de la tienda (checkout y CORS).
- **Previews**: una por branch, con URL propia; conviven con producción.
  El plan fija cuántas previews activas y proyectos podés tener (una tienda
  es un proyecto: ver [Trabajar en equipo](#trabajar-en-equipo));
  `hermes deployments rm --branch <x>` borra una. Una preview sin deploys
  nuevos vence (se borra sola): `hermes deploy --preview` y
  `hermes deployments` dicen cuándo («vence el 02/12 (en 30 días)»), y cada
  deploy nuevo de la branch corre la fecha.
- **Rollback**: vuelve a subir la versión guardada de ese deploy (con los
  tokens vigentes de la tienda). Se puede volver a cualquier deploy que haya
  estado en el aire.

### Variables de entorno

Tus claves (analytics, un CMS…) viven en Hermes, por proyecto y entorno, y
llegan al worker en cada deploy (como en Oxygen o Vercel):

```bash
hermes env set NEXT_PUBLIC_GA_ID=G-ABC123            # normal (se ve en claro)
hermes env set CMS_TOKEN="$(cat cms-token.txt)" --secret   # secreta: nunca vuelve en claro
hermes env set CMS_URL=https://cms-pruebas.x.com --environment preview
hermes env list                                      # las secretas, enmascaradas
hermes env rm CMS_URL --environment preview
hermes env pull                                      # baja las NO secretas a tu .env (para hermes dev)
hermes deploy                                        # recién acá se aplican
```

- **No redeploya solo**: un cambio se aplica en el próximo `hermes deploy`
  (en el server, con `process.env.CMS_TOKEN` en Next).
- Las `NEXT_PUBLIC_*` se compilan en el build: `hermes deploy` las pone en el
  entorno del build (también en CI con `HERMES_DEPLOY_TOKEN`). Por eso no
  pueden ser secretas. Las secretas nunca entran al build, aunque estén en tu
  `.env`.
- Las de `preview` valen para todas las branches. Hasta 50 por proyecto y
  entorno, 5 KB por valor; `HERMES_*`, `CF_*`, `CLOUDFLARE_*` y `ASSETS` son
  reservadas.
- Para un secreto, mejor `"$(cat archivo)"` que tipearlo (queda en el
  historial de tu shell).

### Logs

```bash
hermes logs                          # en vivo (hasta 15 minutos, Ctrl+C para salir)
#    15:02:11  GET    200  /productos/remera  84 ms
#    15:02:11      │ log   precio sin stock: remera-azul
#  ✘ 15:02:14  POST   500  /api/newsletter  210 ms  (exception)
#  ✘ 15:02:14      │ error TypeError: fetch failed
hermes logs --status error --since 1h --no-follow   # los errores de la última hora
hermes logs --preview --search checkout             # la preview de tu branch
hermes logs --json | jq .                           # un evento JSON por línea
```

Pedidos, `console.log`/`console.error` y excepciones de la tienda publicada
(hasta 7 días atrás). La CLI no habla con Cloudflare: Hermes consulta sólo
los scripts de tu marca y tapa los headers sensibles (`cookie`,
`authorization`, `x-storefront-private-token`) y los tokens que aparezcan en
tus mensajes. Pide el mismo rol que deployar.

### Tu dominio

```bash
hermes domains add www.mitienda.com --wait
#  ✔ Dominio agregado a "mi-tienda" (mi-marca).
#  ○ pendiente  www.mitienda.com  (tienda · mi-tienda)
#      Esperando que cargues el CNAME
#      Cargá en el DNS de tu dominio:
#        CNAME www.mitienda.com  →  fallback.hermescdn.app
#      Opcional — Solo si tu dominio hoy apunta a otro sitio …:
#        TXT   _cf-custom-hostname.www.mitienda.com  →  …
#  www.mitienda.com: Emitiendo el certificado (automático, no tenés que hacer nada)
#  ✔ https://www.mitienda.com en el aire.
hermes domains list                 # estado (pendiente / activo / error)
hermes domains remove www.mitienda.com
```

- `mitienda.com` se conecta como `www.mitienda.com` (un dominio pelado no
  puede ser CNAME; redirigí el apex a `www` desde tu proveedor de DNS).
- El checkout hosteado de la marca se sirve en el **mismo dominio**:
  `https://www.mitienda.com/checkout/...` (el despacho de Pow manda
  `/checkout`, `/checkout/*` y `/rails-api/v2/{cart,checkout,geo,users}` al
  checkout; tu tienda no puede usar esos paths: poné el carrito en otra
  ruta, p. ej. `/carrito`). La excepción es `/rails-api/v2/cart/recover`, el
  link «Recuperar carrito» de los mails: lo atiende tu tienda, y los templates
  ya lo traen. Las sesiones de checkout de la marca abren ahí
  (`https://www.mitienda.com/checkout/s/cs_…`) en cuanto el dominio queda
  activo.
- `--checkout-subdomain` suma además `checkout.mitienda.com` (opt-in, para un
  front hosteado afuera de Pow que quiere el checkout bajo su dominio). Si la
  marca no tiene un `www.` activo en el hosting pero sí ese `checkout.`, las
  sesiones abren en `https://checkout.mitienda.com/checkout/s/cs_…`.
- **Sólo cargás el CNAME.** Cuando apunta a `fallback.hermescdn.app`,
  Cloudflare valida el dominio y emite el certificado (SSL) solo; no hay TXT
  del certificado. El DNS puede tardar de minutos a unas horas. `--wait`
  espera (hasta 15 min, `--timeout <s>`) y muestra cada paso; si no,
  `hermes domains list` cuando quieras.
- **Antes de salir**, cargá el dominio definitivo:
  `hermes env set CANONICAL_HOST=https://www.mitienda.com` y volvé a correr
  `hermes deploy`. Los templates lo usan en el canonical, el sitemap y los datos
  estructurados; sin él, las páginas salen sin canonical.
- El TXT `_cf-custom-hostname` es **opcional**: sólo si tu dominio hoy apunta
  a otro sitio y querés achicar el corte. Cargalo antes de cambiar el CNAME:
  el dominio queda verificado de antemano y, al cambiar el CNAME, sólo falta
  el certificado (unos minutos, automático).
- Un dominio que ya usa otra marca, o uno de Pow, se rechaza.

Cómo funcionan el login, los tokens y los permisos de la CLI: [`cli.md`](./cli.md).

### Los mails de la marca (remitente)

Los mails que Pow le manda al comprador (confirmación de compra, estados del
pedido, código de login, cupones de la ruleta, pedidos de reseña) salen con
el nombre de la marca. Como en Shopify:

- **Por defecto no hay que hacer nada.** Salen de la dirección de Pow
  (`no-reply@pow.la`, firmada con DKIM) con el nombre de la marca —
  `Mi Marca <no-reply@pow.la>` — y las respuestas del comprador van al email de
  la marca (`Reply-To`). No caen en spam porque nunca falsificamos el dominio
  de la marca. Algunos clientes de mail muestran «vía pow.la».
- **Opcional: autenticar el dominio** para que salgan desde
  `ventas@mitienda.com`: mejor entregabilidad y sin el «vía». Por ahora
  está habilitado para algunas marcas (piloto); si la tuya no lo tiene, la
  CLI y el admin te lo dicen («Todavía no disponible para tu marca»).

```bash
hermes mail-domains add mitienda.com
#  ✔ mitienda.com agregado a los mails de mi-marca.
#  ○ pendiente  mitienda.com
#      Cargá en el DNS de tu dominio:
#        CNAME abc…._domainkey.mitienda.com  →  …   (×3, DKIM)
#        MX    bounce.mitienda.com           →  10 …
#        TXT   bounce.mitienda.com           →  v=spf1 include:… ~all
#      Recomendado (DMARC): TXT _dmarc.mitienda.com  →  v=DMARC1; p=none; rua=mailto:dmarc@mitienda.com
hermes mail-domains list                          # remitente actual + estado (pendiente / verificado / error)
hermes mail-domains verify mitienda.com           # volver a chequear ya
hermes mail-sender set ventas@mitienda.com --reply-to atencion@mitienda.com
hermes mail-sender set pow                        # volver a la dirección de Pow
hermes mail-domains remove mitienda.com
```

- Lo mismo desde el admin: **Emails → Remitente y dominio de envío** (registros con
  botón de copiar, estado que se refresca solo, selector de remitente y
  reply-to).
- Los 3 CNAME son de DKIM (obligatorios). El MX y el TXT de `bounce.` son el
  MAIL FROM propio (SPF alineado con tu dominio); si no los cargás, los
  mails igual salen firmados con DKIM. DMARC es recomendado: arrancá con
  `p=none` y cambiá el `rua` por un email que leas.
- El DNS puede tardar hasta 72 h. Pow lo re-chequea solo (y cada vez que
  abrís la pestaña o corrés `list`); si a las 72 h todavía no se ven los CNAME,
  queda en error: revisá los registros, sacalo y volvé a agregarlo.
- El remitente sólo puede ser de un dominio tuyo **verificado**. Si después
  se desverifica (borraron un CNAME), los mails vuelven solos a salir desde
  Pow, te avisamos por mail, y cuando vuelve a verificar salen otra vez
  desde tu dominio.
- Escribir pide ser admin de la marca (como `hermes link`). Un dominio de
  otra marca, o de Pow, se rechaza.

### Trabajar en equipo

Una tienda tiene **un proyecto**, y varios developers con acceso a la marca
trabajan sobre él, como con Hydrogen/Oxygen:

- **Un proyecto, no uno por persona.** `hermes link` usa el proyecto que la
  marca ya tiene (si tiene uno, sin preguntar el nombre; si tiene varios,
  elegís de la lista). No crees otro con tu nombre: el plan fija cuántos
  proyectos puede tener la marca (muchas veces, 1) y uno nuevo no se podría
  deployar. Si te pasás del tope con `--project`, el link te lo dice y te
  sugiere el que existe.
- **Tu branch → `hermes deploy --preview`.** Cada uno trabaja en su branch
  de git y la publica en su URL de preview.
- **Producción → `main` desde CI** con `hermes deploy-token` (abajo).
- **El código, por git.** Commiteá `.hermes/project.json` (marca, proyecto y
  API, sin secretos): así todos —y el CI— deployan al mismo proyecto. El
  `.env` no se commitea.
- **Cada uno con sus tokens.** `hermes link` crea **tus** tokens de
  desarrollo (personales, con `localhost` para CORS) y los escribe en tu
  `.env`. No toca los de la tienda publicada ni los de tus compañeros, así
  que linkear un proyecto que ya está en el aire es seguro. Si te sacan el
  acceso a la marca, tus tokens dejan de valer (en ≤ 1 minuto).
  `hermes env pull --rotate` y `hermes unlink --revoke` sólo tocan los tuyos.
- **La tienda tiene los suyos.** Los maneja Hermes por proyecto y entorno.
  Para rotarlos (p. ej. si sospechás que se filtraron): `hermes tokens
  rotate --runtime` (admin de la marca); Hermes re-deploya con los nuevos y
  después revoca los anteriores, sin cortar la tienda.
- **Previews por branch.** `hermes deploy --preview` publica tu branch en su
  propia URL sin tocar producción: es lo que se comparte para revisar un PR.
- **Sin pisarse.** `hermes deploy` avisa si el deploy activo es de un commit
  que no está en tu branch (quién, cuándo, qué commit) o si tenés cambios
  sin commitear, y pide confirmación. `hermes deployments` muestra commit,
  branch y quién deployó cada versión.
- **Deploy desde CI.** Un admin crea un token de deploy del proyecto
  (`hermes deploy-token create`, se muestra una vez) y lo carga como secreto
  `HERMES_DEPLOY_TOKEN`. Con esa variable, `hermes deploy` no necesita login;
  el token sólo sirve para deployar ese proyecto de esa marca (y ese entorno,
  si lo creaste con `--environment`). `hermes deploy-token list` / `revoke`.

GitHub Actions: producción al pushear a `main` y una preview por PR (que se
borra al cerrarlo).

```yaml
# .github/workflows/hermes.yml
name: Hermes
on:
  push:
    branches: [main]
  pull_request:
    types: [opened, synchronize, reopened, closed]

concurrency:
  group: hermes-${{ github.event.pull_request.number || 'main' }}
  cancel-in-progress: false

jobs:
  deploy:
    if: github.event_name == 'push' || github.event.action != 'closed'
    runs-on: ubuntu-latest
    env:
      HERMES_DEPLOY_TOKEN: ${{ secrets.HERMES_DEPLOY_TOKEN }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # para el aviso de commits (git merge-base)
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Producción
        if: github.event_name == 'push'
        run: npm run hermes -- deploy --yes
      - name: Preview del PR
        if: github.event_name == 'pull_request'
        run: npm run hermes -- deploy --preview --branch "${{ github.head_ref }}" --yes

  borrar-preview:
    if: github.event_name == 'pull_request' && github.event.action == 'closed'
    runs-on: ubuntu-latest
    env:
      HERMES_DEPLOY_TOKEN: ${{ secrets.HERMES_DEPLOY_TOKEN }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run hermes -- deployments rm --branch "${{ github.head_ref }}" --yes
```

- En CI va `--yes`: no hay a quién preguntar, y `main` es la verdad (si
  alguien deployó a mano desde otra branch, el push a `main` lo pisa a
  propósito). Para que el aviso de commits funcione en una máquina, el
  commit del deploy activo tiene que estar en tu copia (`git fetch`).
- Un token sin `--environment` sirve para producción y previews. Si querés
  que los PR no puedan publicar producción, usá dos: uno `--environment
  production` (secreto de un *environment* de GitHub protegido) y otro
  `--environment preview`.
- La tienda trae la CLI como devDependency: `npm run hermes -- <comando>`
  usa la versión del proyecto, sin instalar nada global (las tiendas
  creadas con `npm create @hermesecommerce/store` traen el script
  `"hermes": "hermes"`; si la tuya no, sumalo al `package.json`).

---

## Quickstart (10 minutos)

Necesitás: el token público `pst_…` de la marca y, para el paso 5, el privado
`psk_…` (ver [Tokens](#1-tokens)).

```bash
export POW=https://<api-de-hermes>/api   # te la pasamos con el acceso
export PST=pst_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx   # público
export PSK=psk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx   # privado (SÓLO server-side)

# 1. Config de la marca (moneda, checkout, Google login)
curl -s "$POW/v2/storefront/config" -H "X-Storefront-Token: $PST"

# 2. Un listado de productos (PLP) y una ficha (PDP)
curl -s "$POW/v2/products?page_number=1" -H "X-Storefront-Token: $PST"
curl -s "$POW/v2/items/remera-basica" -H "X-Storefront-Token: $PST"

# 3. Agregar al carrito: el PRIMER add crea el carrito y devuelve el token en
#    el header de respuesta X-Cart-Token (guardalo: dura 30 días)
curl -si "$POW/v2/cart/add" -H "X-Storefront-Token: $PST" \
  -H 'Content-Type: application/json' \
  -d '{"variant_id": 12345, "quantity": 1}' | grep -i x-cart-token
export CRT=crt_...   # el valor del header

# 4. Crear la sesión de checkout hosteado y mandar al comprador a `url`
curl -s "$POW/v2/checkout_sessions" -H "X-Storefront-Token: $PST" \
  -H 'Content-Type: application/json' \
  -d "{\"cart_token\":\"$CRT\",
       \"return_url\":\"https://tienda.agencia.com/gracias\",
       \"cancel_url\":\"https://tienda.agencia.com/carrito\"}"
# → { "id": "cs_…", "url": "https://www.marca.com/checkout/s/cs_…", "expires_at": "…" }

# (return_url y cancel_url son opcionales: en localhost mandá sólo cart_token)

# 5. Cuando vuelve a tu return_url (?order_id=…&checkout_session_id=cs_…),
#    consultá el estado SERVER-SIDE con el token privado
curl -s "$POW/v2/checkout_sessions/cs_..." -H "X-Storefront-Private-Token: $PSK"
# → { "status": "completed", "payment_status": "paid", "order_id": 987, "amount": 45999.9, … }
```

El mismo flujo en TypeScript (server-side, p. ej. una route handler de Next.js):

```ts
const POW = 'https://<api-de-hermes>/api'; // te la pasamos con el acceso (con el SDK no hace falta)
const PST = process.env.HERMES_PUBLIC_TOKEN!; // pst_…
const PSK = process.env.HERMES_PRIVATE_TOKEN!; // psk_… (nunca al navegador)

async function pow<T>(path: string, init: RequestInit = {}): Promise<{ data: T; res: Response }> {
  const res = await fetch(`${POW}${path}`, {
    ...init,
    headers: {
      'X-Storefront-Token': PST,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => null)) as T;
  if (!res.ok) {
    const e = data as { error?: string; errors?: string[] } | null;
    throw new Error(e?.error ?? e?.errors?.join(' · ') ?? `HTTP ${res.status}`);
  }
  return { data, res };
}

// Agregar al carrito (crea el carrito si no hay token)
export async function agregar(variantId: number, cartToken?: string) {
  const { data, res } = await pow('/v2/cart/add', {
    method: 'POST',
    headers: cartToken ? { 'X-Cart-Token': cartToken } : {},
    body: JSON.stringify({ variant_id: variantId, quantity: 1 }),
  });
  return { data, cartToken: res.headers.get('X-Cart-Token') ?? cartToken };
}

// Ir a pagar: sesión de checkout hosteado → redirect
export async function irAPagar(cartToken: string) {
  const { data } = await pow<{ id: string; url: string }>('/v2/checkout_sessions', {
    method: 'POST',
    body: JSON.stringify({
      cart_token: cartToken,
      return_url: 'https://tienda.agencia.com/gracias',
      cancel_url: 'https://tienda.agencia.com/carrito',
    }),
  });
  return data.url; // redirect 303 a esta URL
}

// En /gracias: el estado real del pago (server-side, token privado)
export async function estado(sessionId: string) {
  const res = await fetch(`${POW}/v2/checkout_sessions/${sessionId}`, {
    headers: { 'X-Storefront-Private-Token': PSK },
    cache: 'no-store',
  });
  return res.json() as Promise<{ status: string; payment_status: string | null; order_id: number | null }>;
}
```

---

## 1. Tokens

Los tokens los emite Pow por marca. Hay dos tipos y nunca se
mezclan: cada header acepta sólo el suyo.

| | Público `pst_…` | Privado `psk_…` |
|---|---|---|
| Header | `X-Storefront-Token` | `X-Storefront-Private-Token` |
| Dónde vive | Puede ir en el navegador o en una app | **Sólo en tu servidor** (variable de entorno). Nunca en el bundle del front |
| Para qué | Identifica la marca en toda la API pública: catálogo, carrito, cuenta, checkout, crear sesiones de checkout | Lo que digan sus scopes: leer el estado de las sesiones de checkout (`checkout_sessions:read`, el default) y, si lo pedís, gestionar webhooks (`webhooks:manage`) |
| Dominios permitidos | Sí: los hosts a los que puede volver una sesión de checkout (`return_url`/`cancel_url`) y desde los que el navegador puede llamar la API (CORS). Se los pedís a Pow | No aplica |

Cómo pedirlos: escribile a tu contacto de Pow con la marca, el nombre de tu
storefront, la lista de dominios (p. ej. `tienda.agencia.com`,
`preview.tienda.agencia.com`) y si vas a usar webhooks. Los permisos del token
privado se eligen al crearlo (mínimo privilegio): por default sólo lee
sesiones de checkout; para webhooks se pide `webhooks:manage` y Pow lo
**vincula a tu token público**, porque tus webhooks sólo reciben las compras
de las sesiones creadas con ese público (otra agencia de la misma marca no ve
tus ventas, ni vos las suyas). El token en claro se muestra UNA sola vez: Pow te
lo pasa por un canal seguro y guarda sólo su hash. Si se filtra, pedí que lo
revoquen (tarda hasta 60 s en propagarse) y te emiten otro. Revocar el token
privado **desactiva sus webhooks** y corta los reintentos pendientes: con el
token nuevo volvés a crear las suscripciones.

**Con la CLI (si tenés usuario del backoffice).** `hermes login` (o `npx
--prefer-online @hermesecommerce/cli@latest login` sin instalarla) y después `hermes link` en la carpeta del proyecto: elegís la marca, se
crean el público y el privado (con `webhooks:manage`, vinculado al público) y
se escriben en tu `.env`. Pide ser admin de la marca. Volver a linkear el
mismo proyecto con la misma cuenta **rota** sus tokens (los anteriores se revocan; los de otra agencia o de Pow no se tocan). Más en
[`cli.md`](./cli.md).

**El privado, según dónde hostees.** Es un secreto de SERVIDOR: nunca en una
`NEXT_PUBLIC_*`, nunca en el repo, nunca en el navegador.

- **Hosting de Hermes (`hermes deploy`):** no hacés nada. Cada deploy pone en
  el worker `HERMES_PUBLIC_TOKEN` y `HERMES_PRIVATE_TOKEN` como secretos: son
  los tokens **de la tienda** (por proyecto y entorno, no los de ningún
  developer), Hermes los guarda cifrados y los vuelve a poner en cada deploy
  y rollback. El privado nunca sale a un `.env` ni al build. Rotarlos: `hermes tokens
  rotate --runtime` (re-deploya con los nuevos y recién después revoca los
  anteriores). Al dar de baja el hosting de la marca se revocan.
- **Desarrollo local:** `hermes link` (o `hermes env pull --rotate`) escribe
  en tu `.env` **tus** tokens de desarrollo, privado incluido. Son personales:
  dejan de valer si te sacan el acceso a la marca o si volvés a linkear.
- **Otro hosting (Vercel, Netlify, tu Cloudflare):** cargá el privado como
  variable de entorno de servidor del proyecto (en Vercel, `HERMES_PRIVATE_TOKEN`
  marcada como *Sensitive*, sin prefijo `NEXT_PUBLIC_`) y pasalo a
  `createStorefrontClient({ privateToken })` sólo en el código de servidor.
  Para producción **no uses el de tu `hermes link`** (es personal: se cae si
  te sacan el acceso o relinkeás): pedile a Pow un privado de la tienda
  (`checkout_sessions:read`, y `webhooks:manage` si usás webhooks).

Con el privado tu servidor puede además informar la IP real del comprador en
los pedidos que la necesitan (hoy, el giro de la ruleta: `roulette.spin(body,
{ visitorIp })`, que manda `X-Visitor-IP`). La API sólo cree esa IP si viene
con un token privado: sin él, el giro anda igual pero sin el tope por
visitante.

**`X-Client-ID`.** Algunas marcas todavía aceptan `X-Client-ID: <marca>` en lugar
del token público. No lo uses en un desarrollo nuevo: la marca puede pasar a
exigir token en cualquier momento (y entonces sin token recibís `401 Falta el
token de storefront`).

**CORS.** Lo recomendado es llamar la API desde tu servidor (SSR, route
handlers, un BFF): así además cacheás el catálogo y el token privado nunca
toca el navegador. Si necesitás llamarla directo desde el navegador, no hace
falta pedir nada aparte: en las rutas públicas (`/api/v2/**`,
`/api/storefront/**`, `/api/resenas/**`) la API acepta como origen
`https://<dominio>` para cada dominio cargado en tu **token público** (los
mismos de `return_url`/`cancel_url`). Reglas:

- Sólo `https://`, host exacto y puerto default. `www.tienda.agencia.com` y
  `tienda.agencia.com` son dominios distintos: cargá los dos si usás los dos.
  No hay wildcards (`*.agencia.com` no existe): cada host de preview
  se carga aparte.
- El pedido real tiene que llevar `X-Storefront-Token` con tu token público:
  el origen se valida contra los dominios de ESE token. El preflight
  (`OPTIONS`, que el navegador manda sin el token) se acepta si el host está
  cargado en algún token público vigente.
- Sin cookies: la respuesta no lleva `Access-Control-Allow-Credentials`. No
  uses `credentials: 'include'`; el carrito y la sesión del comprador viajan
  en headers (`X-Cart-Token`, `X-Customer-*`, expuestos por CORS).
- `X-Storefront-Private-Token` nunca se acepta por CORS, a propósito, y un
  token privado en `X-Storefront-Token` no habilita nada.
- Si se revoca el token o se quita un dominio, deja de valer en ≤ 60 s.
- Desarrollo local: los tokens de desarrollo que crea `hermes link` traen
  `localhost` entre sus dominios, así que con ESE token público se acepta
  `http://localhost:<puerto>` y `http://127.0.0.1:<puerto>`. Los demás
  tokens, no. (`localhost` no sirve como `return_url`/`cancel_url`: ver
  [Checkout](#6-checkout).)

---

## 2. Config de la marca

`GET /api/v2/storefront/config` es lo primero que pide tu storefront (cacheala
unos minutos):

- `checkout`: la configuración del checkout hosteado (marca, logo, datos
  fiscales, colores, fuente, GTM, etc.) o `null`.
- `google_client_id`: si está, la marca tiene login con Google.

Otros endpoints útiles para armar el layout: `GET /api/v2/categories/header`
(menú), `GET /api/v2/settings/footer`, `…/announcement`, `…/popup`,
`…/integrations` (píxeles, GTM, chat, etc.), `GET /api/v2/storefront/apps`
(qué apps tiene instaladas la marca: reseñas, etiquetas, favoritos…).

### Google Tag Manager

**Qué hacés vos: pasarle a Pow el contenedor de la marca** (`GTM-XXXXXXX`). Se
carga una sola vez y lo usan la tienda y el checkout, así la visita y la compra
se miden juntas. Las tiendas creadas con `npm create @hermesecommerce/store` ya
vienen preparadas: cuando el contenedor está cargado, empiezan a medir solas,
sin tocar código ni volver a publicar. Sin contenedor no se carga nada.

- **Con el hosting de Hermes tenés Google Tag Gateway** sin configurar nada: el
  script de Google se pide por el dominio de la tienda (`/gtg/`) y se pierden
  menos mediciones. Si esa ruta falla, la página se lo pide directo a Google.
  `/gtg` queda reservada: no la uses para una página tuya.
- **Hosteada en otro lado**, mide igual, con el script directo de Google.
- **No frena la carga**: GTM se baja con el primer gesto de la persona (toque,
  scroll, mouse o tecla), o a los 10 segundos. Quien se va antes sin tocar nada
  no se cuenta. Si llegó de una campaña (`gclid`, `gbraid`, `wbraid`, `fbclid` o
  `utm_…` en la dirección) no espera el gesto, y en `/checkout/…` tampoco.
- **No mide en `localhost` ni en `*.hermescdn.app`** (previews y dirección
  provisoria), para que tus pruebas no se mezclen con las visitas reales. Para
  probar ahí, agregá `?gtm_debug=1` a la dirección. Las previews de otro hosting
  (`*.vercel.app`, `*.netlify.app`…) **sí miden**: filtralas en el contenedor.

**No pegues también el código de GTM a mano**: podría medir todo dos veces.

**Los eventos de ecommerce los manda tu tienda.** Hermes carga GTM, pero no sabe
qué pantalla armaste. **Las tiendas creadas con el generador desde la 0.5.0 ya
los mandan todos**, con los mismos campos que el resto de las tiendas de Hermes
(menos `item_label`, ver abajo): si no cambiás esas pantallas, no hagas nada.

| Evento | Quién lo manda | Cuándo |
|---|---|---|
| `view_item_list` | La tienda: categoría y búsqueda | Al mostrar el listado, y de nuevo con otra página, filtro u orden |
| `select_item` | La tienda: categoría y búsqueda | Al tocar un producto del listado |
| `search` | La tienda: búsqueda | Al mostrar los resultados, los haya o no. De nuevo con otro término, filtro u orden; al pasar de página, no |
| `view_item` | La tienda: ficha | Al mostrarla, y al elegir otro color |
| `click_tabla_talle` | La tienda: ficha | Cada vez que se abre la guía de talles. Desde la 0.8.0 de `@hermesecommerce/storefront` |
| `add_to_cart` | La tienda | Cuando la API confirmó que se agregó, con las unidades que entraron |
| `remove_from_cart` | La tienda: carrito | Al quitar o restar, con las unidades que salieron. Sumar no manda nada |
| `view_cart` | La tienda: carrito | Al entrar, si tiene productos |
| `begin_checkout` | La tienda: carrito | Al tocar «Finalizar compra». El checkout de Pow no lo repite |
| `add_shipping_info`, `add_payment_info` | El checkout de Pow. Con checkout propio, tu tienda | |
| `purchase` | **La página a la que vuelve el comprador**, una sola vez: ver abajo | Con el pago acreditado |

Recargar la página o volver a entrar es otra vista y se cuenta de nuevo, como en
cualquier tienda. Volver a dibujarla (agregar al carrito, cambiar una cantidad) no.

**Si armaste tus pantallas**, usá los mismos helpers de
`@hermesecommerce/storefront/gtm`. Los `gtm…From` arman el evento con lo que ya
te devolvió la API, y `trackGtm` lo empuja. Ninguno tira: si falta un dato
devuelven `null`, y si la medición falla `trackGtm` devuelve `false`. Sin
contenedor no hacen nada.

```tsx
// En el servidor: la ficha.
import { gtmBrandFrom, gtmViewItemFrom } from '@hermesecommerce/storefront/gtm';
const brand = gtmBrandFrom(process.env.HERMES_TENANT);
const evento = gtmViewItemFrom(producto, { brand, category: 'Remeras' });

// En un client component que recibe `evento`. El ref evita medir dos veces la misma vista.
import { trackGtm, type GtmEvent } from '@hermesecommerce/storefront/gtm';
export function MedirVista({ evento }: { evento: GtmEvent | null }) {
  const medido = useRef('');
  useEffect(() => {
    const id = evento?.ecommerce.items?.[0]?.item_id ?? '';
    if (!evento || medido.current === id) return;
    medido.current = id;
    trackGtm(evento);
  }, [evento]);
  return null;
}
```

| Pantalla | Helper |
|---|---|
| Listado | `gtmViewItemListFrom(items, { brand, list: { id: slug, name }, startIndex })`. `startIndex` es la posición del primero: `(página - 1) * items_per_page`. En la búsqueda, `list: GTM_SEARCH_LIST` |
| Resultados de una búsqueda | `gtmSearchFrom(termino)`, y en el navegador `trackGtmSearch(evento)` en vez de `trackGtm`: ya evita repetirla |
| Toque en un producto | `gtmSelectItemFrom(eventoDelListado, variantId)` |
| Ficha | `gtmViewItemFrom(producto, { brand, category, variant, optionId })`. `variant` y `optionId` sólo si se eligió otro color: la respuesta de `changeVariant` y el id del color |
| Guía de talles | `watchGtmSizeGuide(viewItem)` en un `useEffect` de la ficha: reconoce sola la solapa «Guía de talles» o «Tabla de talles» |
| Agregar | `gtmAddToCartFrom(data)`, con la respuesta de `cart.addLine` |
| Quitar o restar | `gtmRemoveFromCartFrom(linea, unidades)` |
| Carrito | `gtmViewCartFrom(cart)` |
| Finalizar compra | `gtmBeginCheckoutFrom(cart)` |

- **Agregar**: el navegador no llama a la API, así que tu Server Action tiene que
  devolver el evento (`evento: gtmAddToCartFrom(data)`) y el botón lo empuja con
  `trackGtm(r.evento)`.
- **Guía de talles con un botón propio**: ponele el atributo `data-guia-de-talles`
  (y `aria-expanded` si también la cierra), o medila vos con
  `trackGtm(gtmSizeGuideFrom(viewItem))`. Una de las dos, no ambas: se contaría
  doble. En una tienda ya creada, actualizá el SDK y sumá la línea de
  `watchGtmSizeGuide` a `MedirVista` (`components/Medir.tsx`).
- **No esperes a la medición** para agregar, navegar ni ir a pagar.
- **No sumes datos personales** (mail, teléfono, documento, dirección) a un evento.
  `search` lleva lo que la persona escribió, sin filtrar.
- Los precios van en pesos y ya con el descuento; lo que se descontó va en
  `discount`. En el carrito, los descuentos se reparten entre los productos: el
  `value` es el total del carrito, sin envío.
- **El SDK no manda `item_label`** (las etiquetas que se ven en el producto, como
  «NUEVO»). Si la marca lo usa en sus reportes, sumalo vos a cada producto de
  `items` antes de empujar el evento.
- Si GTM todavía no cargó, los eventos quedan guardados y salen cuando carga. Lo
  guardado vive en la página: si la persona se va antes, se pierde.

**La compra (`purchase`).** Depende de cómo cobrás:

- **Checkout hosteado con `return_url`** (lo normal): el comprador vuelve directo
  a tu tienda, así que lo manda tu página de vuelta. Las tiendas creadas con el
  generador desde la 0.5.0 ya lo hacen en `/checkout/vuelta`. Si armaste la tuya:

  ```tsx
  // En el servidor, con la sesión leída con el token privado. Nunca con la query.
  import { gtmPurchaseFrom } from '@hermesecommerce/storefront/gtm';
  const purchase = gtmPurchaseFrom(await hermes.checkoutSessions.get(id)); // null si no está paga

  // En un client component que recibe `purchase`.
  import { trackGtmPurchase } from '@hermesecommerce/storefront/gtm';
  useEffect(() => {
    if (purchase) trackGtmPurchase(purchase);
  }, [purchase]);
  ```

  Sale sólo con el pago acreditado y no se repite al recargar. Lleva el número de
  pedido (`transaction_id`), los productos (`items`), el total de los productos
  sin envío (`value`), y el envío y el IVA aparte (`shipping`, `tax`). Si la
  sesión viniera sin `items`, sale igual: sin productos y con el total del pedido
  en `value`. Un pago pendiente (transferencia, efectivo) no se mide en el
  navegador, salvo que el comprador vuelva a abrir la página cuando ya se acreditó.
- **Checkout hosteado sin `return_url`**: lo manda la confirmación del checkout.
  No hagas nada.
- **Checkout propio** ([6 (b)](#b-checkout-propio)): lo mandás vos en tu
  confirmación, cuando la API dice que el pedido está pago. Podés usar
  `trackGtmPurchase` con tu propio evento (`value` sin el envío):
  `{ event: 'purchase', ecommerce: { transaction_id: String(order_id), value, currency, items } }`.

El `transaction_id` tiene que ser siempre el número de pedido, como texto. Es el
mismo que usa Pow cuando también manda la compra desde el servidor: con el mismo
número, Google Analytics la cuenta una vez.

**Si tu tienda ya existe**, actualizá `@hermesecommerce/storefront` a 0.5.0 o
más nueva y sumá esto al principio del `<body>` del layout:

```tsx
import { gtmFrom, gtmScript } from '@hermesecommerce/storefront/gtm';

// Sin el catch, `next build` falla si la API no contesta.
const config = await hermes.config.get().catch(() => null);
const gtm = gtmFrom(config, { hosted: Boolean(process.env.HERMES_ENVIRONMENT) });

{gtm && <script id="gtm" dangerouslySetInnerHTML={{ __html: gtmScript(gtm, { skipPaths: ['/home/preview'] }) }} />}
```

`skipPaths` son las rutas donde no se mide: `/home/preview` es la vista previa del
editor de inicio. Sumá también los eventos y el `purchase` de la vuelta (arriba).

**Si tu CSP es obligatoria** (no `Report-Only`):

- El `<script>` es inline: necesita `'unsafe-inline'` o un `nonce`. Con `nonce`,
  ponéselo a ese `<script nonce={nonce}>`: `gtmScript` le pasa el mismo a GTM. Lo
  que GTM carga después pide además `'strict-dynamic'` o sus hosts.
- Partí de `GOOGLE_TAGS` en `lib/security-headers.ts` del template: cubre GTM,
  Analytics y las conversiones de Google Ads más comunes. Si lo copiaste de una
  versión anterior, sumale a `hits` `https://analytics.google.com` (el comodín
  `*.analytics.google.com` no lo incluye) y `https://ad.doubleclick.net`.
- Lo que **no** cubre: `https://pagead2.googlesyndication.com` y
  `https://*.google.com` (Ads y audiencias), y los dominios de Google de otros
  países (`www.google.com.uy`…).
- El modo Vista previa de GTM pide además `https://tagmanager.google.com`,
  `https://fonts.googleapis.com`, `https://fonts.gstatic.com`,
  `https://ssl.gstatic.com` y `https://www.gstatic.com`.
- Los píxeles que cargues adentro del contenedor (Meta, TikTok, mapas de calor)
  piden sus propios hosts.
- Las variables «JavaScript personalizado» de GTM piden `'unsafe-eval'`: mejor
  usá plantillas personalizadas.

La lista completa está en la
[guía de CSP de Google](https://developers.google.com/tag-platform/security/guides/csp).

**Para comprobarlo**: abrí la tienda, tocá la pantalla y en la pestaña Red del
navegador buscá `gtg/?id=GTM-…` (o `gtm.js` si está hosteada afuera). También
podés entrar con [Tag Assistant](https://tagassistant.google.com).

---

## 3. Catálogo

| Qué | Endpoint |
|---|---|
| Listado general / búsqueda en el listado | `GET /api/v2/products?q=&page_number=` |
| Listado de una categoría | `GET /api/v2/products/category/{slug}` |
| Filtros (facetas) | `GET /api/v2/products/filters` |
| Ficha de producto (PDP) | `GET /api/v2/items/{slug}` |
| Cambiar color / variante en la ficha | `GET /api/v2/items/{id}/change_variant`, `…/update_variant` |
| Relacionados / "completá el look" | `GET /api/v2/items/{id}/related`, `…/look` |
| Buscador inteligente (con la app; ver [10](#10-buscador-inteligente)) | `GET /api/v2/search/suggest?q=`, `GET /api/v2/search?q=`, `GET /api/v2/search/config` |
| Sitemap | `GET /api/storefront/sitemap` |

Los listados paginan con `page_number` (el tamaño de página lo define la
marca y vuelve en `items_per_page`, junto con `total` y `current_page`). Los
filtros (`multicolors`, `multisizes`, `multicategories`, `min_and_max_price`,
`discount_ranges`, propiedades por nombre como `Color`/`Talle`…) y el orden
(`price=1` / `price=-1`, `views`, `new`) están en la spec, igual que las facetas disponibles
(`/v2/products/filters`). Los precios vienen formateados en la moneda de la
marca además del número, tal cual los usa el storefront de Pow.

```ts
const { data } = await pow<{ items: unknown[]; total: number; items_per_page: number }>(
  `/v2/products/category/remeras?page_number=1&price=1`,
);
```

**Cache.** Cacheá el catálogo y el contenido por tags y purgalos con el
webhook `storefront/revalidate`: ver [8. Cache y purga](#8-cache-y-purga). No
cachees nada del carrito, la cuenta ni el checkout.

---

## 4. Carrito

- El carrito se identifica con un token `crt_…` en `X-Cart-Token`.
- El **primer** `POST /api/v2/cart/add` sin token crea el carrito y devuelve el
  token en el **header de respuesta** `X-Cart-Token` (una sola vez). Guardalo
  en una cookie httpOnly de tu dominio.
- Vive 30 días desde la última actividad. Un token vencido o inválido no da
  error: `GET /api/v2/cart` devuelve el carrito vacío.
- No hay reserva de stock: el stock se valida al agregar y de nuevo al pagar.

| Qué | Endpoint |
|---|---|
| Ver el carrito | `GET /api/v2/cart` |
| Agregar | `POST /api/v2/cart/add` `{ "variant_id": 123, "quantity": 1 }` |
| Cambiar cantidad | `PATCH /api/v2/cart/items/{id}` `{ "quantity": 2 }` |
| Sacar | `DELETE /api/v2/cart/items/{id}` |
| Cupón | `POST /api/v2/cart/apply_coupon` `{ "code": "…" }` · `POST /api/v2/cart/remove_coupon` |
| Recomendados | `GET /api/v2/cart/recommended` |
| Productos para regalar (si el carrito trae `gift_products_base_cents`) | `GET /api/v2/cart/gift_products`; se agregan con `"gift_product": true` |

```bash
curl -s "$POW/v2/cart" -H "X-Storefront-Token: $PST" -H "X-Cart-Token: $CRT"
```

---

## 5. Cuenta del comprador

Login con email y contraseña (`POST /api/v2/users/sign_in`), registro
(`…/sign_up`), código por mail (`…/send_code` + `…/verify_code`) y Google
(`POST /api/v2/users/google` con el `credential` de Google Identity Services,
usando el `google_client_id` de la config).

Las respuestas de login devuelven la sesión en **headers**:
`X-Customer-Token` (access, 15 minutos) y `X-Customer-Refresh` (refresh
rotativo, con su vida en `X-Customer-Refresh-Max-Age`). Guardalos en cookies
httpOnly. Mandá `X-Customer-Token` en las rutas de la cuenta (`/v2/users/me`,
`orders`, `addresses`, `profile`, `password`); cuando vence (401), canjeá el
refresh en `POST /api/v2/users/refresh` (te devuelve un par nuevo: el refresh
viejo deja de valer). `DELETE /api/v2/users/sign_out` cierra la sesión.

---

## 6. Checkout

Hay dos caminos. Para la mayoría de las agencias, el (a).

### (a) Checkout hosteado de Pow (recomendado)

El comprador paga en el checkout de Pow, **en el dominio de la marca**
(`https://<marca>/checkout/s/<id>`): mismos medios de pago, antifraude,
facturación y mails que el resto de la marca, sin que vos toques datos de pago.
El host del link es, en este orden: el dominio propio activo de la tienda
hosteada en Hermes (`www.<dominio>`; con varios, el conectado más
recientemente), su `checkout.<dominio>` activo (`--checkout-subdomain`), o el
storefront que Pow tiene configurado para la marca.

1. **Crear la sesión** — `POST /api/v2/checkout_sessions` con el token
   **público** de tu storefront (es el que tiene tus dominios permitidos):

   ```json
   { "cart_token": "crt_…",
     "return_url": "https://tienda.agencia.com/checkout/vuelta",
     "cancel_url": "https://tienda.agencia.com/carrito" }
   ```

   **Rutas reservadas.** En el hosting de Hermes, `/checkout` y todo lo de abajo
   son del checkout de Pow, menos **`/checkout/vuelta`**, que es de tu tienda. Es
   la que usan las tiendas creadas con el generador, y la que conviene: ahí GTM
   carga enseguida y no se pierde la compra. También sirve cualquier ruta fuera de
   `/checkout`.

   `return_url` y `cancel_url` son **opcionales** (cada una por separado).
   Si las mandás: https, sin puerto ni credenciales, y el host tiene que
   estar entre los dominios permitidos del token o ser un host propio de la
   marca en el hosting de Hermes (su `www.<dominio>` activo o el host por
   defecto `…--<marca>.hermescdn.app` de un deploy); si no: 422. El carrito
   tiene que tener al menos un producto.

   **Desarrollo local (localhost, Hydrogen, etc.):** `http://localhost` no
   puede ser `return_url` (no es https ni un dominio cargado). Creá la sesión
   sólo con `{ "cart_token": "crt_…" }`: la compra termina en la página de
   confirmación del checkout de la marca y "Volver a la tienda" lleva a la
   tienda de la marca. El estado del pago lo seguís leyendo con
   `GET /api/v2/checkout_sessions/{id}` o el webhook `checkout/completed`. Si
   la tienda todavía no tiene habilitadas las sesiones sin URL, el `POST`
   contesta 422 `"Esta tienda todavía no admite sesiones sin URL de vuelta"`:
   pedíselo a Pow o mandá las dos URLs.
   Respuesta `201`: `{ "id": "cs_…", "url": "https://www.marca.com/checkout/s/cs_…", "expires_at": "…" }`.

2. **Redirigir** al comprador a `url` (un 303 desde tu servidor o
   `window.location`). La sesión es de **un solo uso** y vence a las **24 h**
   sin abrirse. Para reintentar, creá otra.

3. **La vuelta.** Al terminar, el comprador vuelve a
   `return_url?order_id=987&checkout_session_id=cs_…`. Si abandona, o la
   sesión ya no sirve (usada, vencida, carrito vacío), vuelve a `cancel_url`.
   Sin `return_url` se queda en la confirmación de la marca; sin `cancel_url`
   "Volver al carrito" y las pantallas de error llevan a la tienda de la marca.

4. **El estado del pago** — nunca confíes en la query de la vuelta: consultá
   `GET /api/v2/checkout_sessions/{id}` desde tu servidor con el token
   **privado**:

   | `status` | Significado |
   |---|---|
   | `open` | Creada o en curso |
   | `completed` | La compra terminó (orden paga, o pedida con un medio offline) |
   | `expired` | Venció sin usarse |

   | `payment_status` | Significado |
   |---|---|
   | `paid` | Pagada (o ya despachada / finalizada) |
   | `pending` | Esperando el pago (p. ej. transferencia o efectivo) |
   | `failed` | La pasarela rechazó el pago |
   | `canceled` | Cancelada, o venció el plazo para pagar |
   | `null` | Todavía no hay orden |

   Si el pago sigue abierto, el GET re-consulta a la pasarela (como mucho cada
   10 s), así que sirve para la página de "gracias" aunque el comprador vuelva
   directo desde Mercado Pago. `amount` viene en la moneda de la marca
   (`currency`).

5. **Webhook** `checkout/completed` (ver [Webhooks](#7-webhooks)): te avisa sin
   que consultes. Usá los dos: el webhook para tu backoffice/CRM y el GET para
   la página de "gracias".

### (b) Checkout propio

Si necesitás un checkout 100% tuyo, la API expone los pasos (`/api/v2/checkout`:
identificación, envío con cotización y sucursales, facturación, medios de pago
y pago con Mercado Pago / saldo MP / medios offline, con `X-Idempotency-Key`).
Es más trabajo y más responsabilidad (datos de pago, errores de pasarela, 3DS);
hablalo con Pow antes de encararlo. Todo está en la spec (tag **Checkout**).

En el hosting de Hermes, armalo **fuera de `/checkout`** (por ejemplo `/pagar`):
esa ruta es del checkout de Pow y la tuya no se vería.

---

## 7. Webhooks

Recibí eventos de la marca en tu servidor:

- `checkout/completed`: sólo de las sesiones de checkout creadas con el token
  público de tu agencia (el vinculado a tu token privado). Las compras hechas
  en el checkout propio de la marca o desde otra agencia no te llegan.
- `storefront/revalidate`: los tags de caché que Pow purgó de la marca (lo
  reciben todas las agencias de la marca). Ver [8. Cache y purga](#8-cache-y-purga).

### Gestionar suscripciones (self-service, token privado)

Todos con `X-Storefront-Private-Token: psk_…` (scope `webhooks:manage`; sin el
scope: 403). Cada token ve y gestiona sólo las suscripciones que creó.

| Qué | Endpoint |
|---|---|
| Listar | `GET /api/v2/webhook_subscriptions` |
| Crear | `POST /api/v2/webhook_subscriptions` `{ "event": "checkout/completed", "url": "https://api.agencia.com/pow/webhooks" }` |
| Borrar | `DELETE /api/v2/webhook_subscriptions/{id}` |
| Rotar el secreto | `POST /api/v2/webhook_subscriptions/{id}/rotate_secret` |
| Evento de prueba | `POST /api/v2/webhook_subscriptions/{id}/test` |

```bash
curl -s "$POW/v2/webhook_subscriptions" -X POST \
  -H "X-Storefront-Private-Token: $PSK" -H 'Content-Type: application/json' \
  -d '{"event":"checkout/completed","url":"https://api.agencia.com/pow/webhooks"}'
# → 201 { "webhook_subscription": { "id": 42, …, "secret": "whsec_…" } }   ← el secreto, UNA vez
```

- La `url` tiene que ser https, de un dominio público (sin IP, puerto ni
  credenciales) y no resolver a una red interna. Hasta 10 suscripciones
  activas por token y 30 altas por día por token.
- El `secret` (`whsec_…`) se muestra **una sola vez**, al crear y al rotar (Pow
  lo guarda cifrado). Rotar invalida el anterior en el acto.
- `POST …/test` (10 por hora por token) manda en el momento un evento
  `webhook/test` firmado y te devuelve `delivered` y el status con el que
  contestó tu endpoint si fue 2xx/4xx/5xx (`{ "delivered": true, "status": 200, … }`).
  Un redirect, un timeout, un error de DNS o un destino bloqueado dan
  `status: null`, sin más detalle. Úsalo para probar la verificación de firma.
- Las entregas reales empiezan cuando Pow habilita los webhooks de la marca
  (avisanos al crear la primera suscripción). El evento de prueba anda siempre.

### Qué recibís

Un `POST` con `Content-Type: application/json` y estos headers:

| Header | Valor |
|---|---|
| `X-Webhook-Event` | `checkout/completed`, `storefront/revalidate` (o `webhook/test`) |
| `X-Webhook-Id` | Id del evento: **el mismo en cada reintento** |
| `X-Webhook-Signature` | `sha256=<hex>`: HMAC-SHA256 del **cuerpo crudo** con tu secreto |

Cuerpo de `checkout/completed`:

```json
{
  "event": "checkout/completed",
  "id": "18342",
  "timestamp": "2026-10-26T15:04:05.123Z",
  "checkout_session": {
    "id": "cs_3f2a…",
    "status": "completed",
    "order_id": 987,
    "amount": 45999.9,
    "currency": "ARS",
    "completed_at": "2026-10-26T15:04:01.000Z"
  }
}
```

`completed` quiere decir que la compra terminó: orden paga **o** pedida con un
medio offline (transferencia, efectivo). Si te importa que esté cobrada,
mirá `payment_status` con `GET /api/v2/checkout_sessions/{id}`.

### Verificar la firma

- **Algoritmo:** HMAC-SHA256, clave = el secreto tal cual (`whsec_…`, UTF-8),
  mensaje = el cuerpo **crudo** (los bytes recibidos, antes de parsear).
  Header: `X-Webhook-Signature: sha256=<hex en minúscula>`.
- **Timestamp y tolerancia:** `timestamp` va dentro del cuerpo firmado y se
  renueva en cada intento. Rechazá eventos con más de **5 minutos** de
  diferencia con tu reloj (protege contra replays).
- **Idempotencia:** guardá los `id` (= `X-Webhook-Id`) procesados y descartá
  los repetidos: un reintento trae el mismo `id`.
- **Comparación** en tiempo constante.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export async function POST(req: Request) {
  const raw = await req.text(); // el cuerpo CRUDO
  const firma = req.headers.get('x-webhook-signature') ?? '';
  const esperada = 'sha256=' + createHmac('sha256', process.env.HERMES_WEBHOOK_SECRET!).update(raw).digest('hex');
  const ok = firma.length === esperada.length && timingSafeEqual(Buffer.from(firma), Buffer.from(esperada));
  if (!ok) return new Response('firma inválida', { status: 401 });

  const evento = JSON.parse(raw) as { id: string; event: string; timestamp: string };
  if (Math.abs(Date.now() - Date.parse(evento.timestamp)) > 5 * 60_000)
    return new Response('evento viejo', { status: 400 });
  if (await yaProcesado(evento.id)) return new Response(null, { status: 200 });

  await encolar(evento); // procesá aparte: contestá rápido
  return new Response(null, { status: 200 });
}
```

### Entrega y reintentos

- Contestá **2xx en menos de 10 s** (procesá en segundo plano).
- **5xx, timeout o error de red** → reintento: hasta **4 intentos** en total,
  con espera exponencial (≈1, 2 y 4 minutos). Después se da por fallido.
- `storefront/revalidate` reintenta menos y más rápido (**3 intentos**, ≈15 y
  30 s): una purga vieja sirve poco y el TTL es la red de seguridad.
- **4xx** → no se reintenta (lo tomamos como "no lo quiero").
- Sin orden garantizado entre eventos distintos.
- **No se siguen redirects**: un 3xx es un fallo y no se reintenta. Apuntá la
  suscripción a la URL final.
- Cada envío resuelve el DNS de tu dominio y sólo conecta a IPs públicas
  (anti-SSRF); un dominio que resuelve a una red interna no recibe nada.

---

## 8. Cache y purga

Pow purga su propia caché cuando algo cambia en la marca (un producto, una
categoría, una landing, la home, los settings…). Tu storefront se entera por
el webhook **`storefront/revalidate`**, con **los mismos tags** que purgamos
nosotros. Así podés cachear agresivo y mostrar los cambios en segundos.

### 1. Taggeá cada respuesta

Cada GET cacheable de la spec trae dos extensiones:

- **`x-cache-tags`**: los tags de esa respuesta, como plantillas. `{nombre}` es
  el parámetro de path o de query con ese nombre (si tu pedido no lo trae, ese
  tag no va). Ejemplos:

  | Endpoint | `x-cache-tags` | `x-cache-ttl` |
  |---|---|---|
  | `GET /v2/items/{id}` (PDP, `id` = slug) | `product`, `product-{id}` | `short` |
  | `GET /v2/products/category/{slug}` | `products`, `category-{slug}` | `short` |
  | `GET /v2/products/filters?category_name=` | `products`, `category-{category_name}` | `short` |
  | `GET /v2/categories/header` | `header`, `categories` | `long` |
  | `GET /v2/home/page_blocks` | `home-page-blocks` | `short` |
  | `GET /v2/landings/{slug}` | `landings`, `landing-{slug}` | `long` |
  | `GET /v2/static_contents/{path}` | `static-contents`, `static-content-{path}` | `long` |
  | `GET /v2/settings/footer` | `footer` | `long` |
  | `GET /v2/settings/*`, `GET /v2/storefront/config` | `settings` (+ el propio) | `long` |

- **`x-cache-ttl`**: el TTL sugerido: `short` = **60 s** (lo que depende de
  precio y stock), `long` = **3600 s** (contenido y configuración), `none` = no
  lo caches (stock en vivo, links de mails). Los segundos están en la raíz de
  la spec (`x-cache-ttl-seconds`). `x-cache-tags: []` = sólo TTL (Pow no purga
  ese dato).

Con el SDK no tenés que armarlos: `pow.catalog.product.cacheTags(slug)`,
`cacheTagsFor('Pdp_show', { id: slug })`, y en Next.js
`createStorefrontClient` de `@hermesecommerce/storefront/next` le pone
`next: { tags, revalidate }` a cada fetch solo.

### 2. Suscribite a `storefront/revalidate`

```bash
curl -s "$POW/v2/webhook_subscriptions" -X POST \
  -H "X-Storefront-Private-Token: $PSK" -H 'Content-Type: application/json' \
  -d '{"event":"storefront/revalidate","url":"https://tienda.agencia.com/api/hermes/revalidate"}'
```

Llega firmado igual que cualquier webhook (ver [Verificar la firma](#verificar-la-firma)):

```json
{
  "event": "storefront/revalidate",
  "id": "rv_marca_179612345_0",
  "timestamp": "2026-10-26T15:04:05.123Z",
  "tags": [
    { "tag": "product-remera-lisa", "mode": "soft" },
    { "tag": "category-sale", "mode": "soft" },
    { "tag": "category-invierno-2025", "mode": "hard" }
  ]
}
```

- **Agrupado:** las purgas se juntan por marca en ventanas de ~10 s: te llega
  a lo sumo un evento cada 10 s por suscripción (hasta 500 tags por evento;
  si hay más, varios eventos con distinto `id`). En un día de mucho movimiento
  (Cyber) no te llueven miles de requests.
- **Idempotencia:** el `id` se repite en los reintentos; purgar dos veces es
  inofensivo, así que podés ignorarlo.

### 3. Purgá: soft por defecto, hard puntual

- **`soft`** (casi todo): marcá el tag stale. El próximo visitante recibe la
  copia anterior al instante y la regeneración corre atrás
  (stale-while-revalidate). Nadie espera y tu origen no recibe una avalancha.
- **`hard`**: algo **dejó de existir** y no hay que servir la copia vieja ni
  una vez: categoría borrada u ocultada, landing despublicada o borrada (y el
  slug viejo de una landing renombrada). Expirá la entrada: el próximo pedido
  espera el dato nuevo.

En Next.js (16+): `soft` → `revalidateTag(tag, 'max')`, `hard` →
`revalidateTag(tag, { expire: 0 })` (`updateTag` sólo anda en Server Actions).
En Next 14/15 `revalidateTag(tag)` siempre expira: los dos modos son hard. El
SDK lo resuelve con `createRevalidateRoute({ secret })`; en otro framework,
`handleRevalidateWebhook({ rawBody, signatureHeader, secret, onTags })`.

> **Limitación conocida:** hoy un producto deshabilitado o borrado no dispara
> purga (ni de su ficha ni de sus listados): sale de tu caché por TTL (60 s,
> `short`). Si para vos es crítico, tratá un 404 de la PDP como "sacalo de tu
> caché".

### 4. El TTL es la red de seguridad

Usá siempre el TTL sugerido aunque estés suscripto: una purga se puede
perder (tu endpoint caído, un despliegue). Con stale-while-revalidate el TTL
no le cuesta latencia al comprador. Sin suscripción, el TTL es lo único que
actualiza tu caché.

### 5. Lo que se prerenderiza en el build

Las páginas estáticas que Next arma en el build (la home, una página de
contacto, todo lo que no lea cookies ni `searchParams`) quedan servidas tal
cual salieron del build hasta su primer revalidate. Si en el build el SDK no
tiene marca ni token, cada pedido falla, tu página cae a su fallback (sin
ruleta, sin banners, el pop-up de newsletter en vez de la ruleta…) y así queda
**después de cada deploy** hasta que se regenera.

- **Con `hermes deploy`** no tenés que hacer nada: el build recibe
  `HERMES_TENANT`, `HERMES_API_URL` y el `HERMES_PUBLIC_TOKEN` de la tienda
  (el `pst_` de runtime del proyecto y entorno), y con eso alcanza para las
  lecturas públicas (`config`, catálogo, contenido, `roulette.config()`). El
  privado nunca entra al build.
- **Hosteada afuera**: esas tres tienen que estar también en el entorno del
  **build**, no sólo en el del servidor. Ojo en Cloudflare con OpenNext: los
  `vars` del `wrangler.jsonc` llegan al worker en runtime, pero `next build`
  no los ve. Nunca pongas el `psk_` en el build: lo que lea el prerender tiene
  que poder leerse con el público.

---

## 9. Reseñas

Si la marca tiene la app Reseñas (`GET /api/v2/storefront/apps`):

- Lista y resumen de un producto: `GET /api/v2/items/{slug}/product_reviews`
  (paginada; filtros por puntaje, compra verificada y con fotos).
- Galería de fotos: `GET /api/v2/items/{slug}/product_reviews/photos`.
- Formulario: `GET /api/v2/product_reviews/form?product_id=` (o `?token=` del
  link del mail de pedido de opinión).
- Alta: `POST /api/v2/product_reviews` (201). Con fotos: el alta devuelve URLs
  firmadas en `uploads` (10 min); subí cada archivo con `PUT` a su URL y
  confirmá con `POST /api/v2/product_reviews/{id}/photos`.
- Baja de los mails de pedido de opinión: `GET`/`POST
  /api/v2/product_reviews/unsubscribe?token=`.

Con la app apagada, estos endpoints contestan 404.

---

## 10. Buscador inteligente

El buscador inteligente es una app del App Store de Hermes
(`buscador-inteligente`): sinónimos, corrección de tipeos («remra» →
remera), prefijos («rem» ya trae remeras), reglas de merchandising del
backoffice (fijar, enterrar u ocultar productos, banners y redirecciones
por término), panel con «Lo más buscado» y categorías destacadas, y un
reporte de búsquedas en el admin. Es el mismo que usan las tiendas de las
marcas de Hermes.

### Instalarlo

La app la instala y la prende la marca (o Pow, a pedido) desde el App Store
del admin. No hay nada que configurar del lado de tu tienda: el storefront
pregunta si está prendida.

```bash
curl https://<api-de-hermes>/api/v2/storefront/apps -H "X-Storefront-Token: pst_…"
# → { "apps": { "buscador-inteligente": { "installed": true, "enabled": true }, … } }
```

Sólo cuenta como prendida si está **instalada y prendida** (`installed` y
`enabled` en `true`); si no aparece, no está instalada. Prenderla o apagarla
purga el tag `settings`: con la caché por tags (ver
[8. Cache y purga](#8-cache-y-purga)) se ve al toque, sin deploy.

### Qué cambia en tu tienda

| | App prendida | App apagada o sin instalar (fallback) |
|---|---|---|
| Página de resultados | `GET /api/v2/search?q=` | `GET /api/v2/products?q=` (la búsqueda del listado) |
| Panel mientras se tipea | `GET /api/v2/search/suggest?q=` + `GET /api/v2/search/config` | el campo de siempre |
| Medición | `POST /api/v2/search/events` | — |

Ante cualquier duda (error de red, respuesta rara), tratala como **apagada**:
la tienda tiene que andar igual sin ella.

Con el SDK:

```ts
// Server (Server Components, Route Handlers)
if (await pow.catalog.searchEnabled()) {            // nunca tira: ante un error, false
  const r = await pow.catalog.search(q, { page_number: 1 });
  if (r.redirect) redirect(r.redirect);              // regla de redirección del backoffice
  // r.items, r.total, r.corrected_query, r.facets, r.attribution_token…
} else {
  const r = await pow.catalog.products({ q, page_number: 1 });
}
const panel = await pow.catalog.searchConfig();     // min_chars, most_searched, featured_categories
const sugerencias = await pow.catalog.suggest('rem', { limit: 6 });
```

`searchEnabled` usa `config.apps()` (tag `settings`, TTL largo);
`config.appEnabled(slug)` hace lo mismo para cualquier app.

### El contrato, en corto

- **`GET /api/v2/search?q=`**: `items` (forma de la PLP, con `pg_id`), `total`,
  `facets` (calculadas sobre lo buscado), `corrected_query` («Mostrando
  resultados para…»), `redirect` (si viene, navegá ahí: no hay resultados),
  `banner`, `pinned_ids`, `sort_options` (usá `sort=<key>`) y
  `attribution_token`. Acepta todos los filtros del listado.
- **`GET /api/v2/search/suggest?q=&limit=`**: `terms`, `categories`, `brands`,
  `attrs` (cada uno con `highlight: [desde, hasta)` de lo tipeado, para
  resaltarlo), hasta 5 `products` (los mismos que la página de resultados, en
  el mismo orden), `total`, `redirect` y `attribution_token`. Pensado para
  pedirse por tecla (meta: menos de 100 ms).
- **`GET /api/v2/search/config`**: el panel antes de tipear: `min_chars`
  (desde cuántas letras sugerir), `most_searched` («Lo más buscado»),
  `featured_categories` (con su `url`) y `recommended`. Tags
  `search-config`, `search-featured` y `settings`: se purga cuando la marca
  cambia la configuración.

### Eventos: por qué importan

Sin eventos **el reporte de búsquedas del admin queda vacío y «Lo más
buscado» no se llena con búsquedas reales** (queda la lista curada a mano).
Tampoco hay datos para saber qué términos dan cero resultados, que es lo que
dice qué sinónimo o redirección cargar. Son cuatro:

| `type` | Cuándo |
|---|---|
| `search` | Se muestra una búsqueda: la página (`origin: 'page'`) o el panel con productos (`origin: 'panel'`) |
| `detail-page-view` | Clic en un resultado |
| `add-to-cart` | Se agrega al carrito un producto que vino de una búsqueda |
| `purchase-complete` | Se compra un producto que vino de una búsqueda |

El `attribution_token` de la respuesta de `/search` o `/suggest` es lo que ata
el clic, el carrito y la compra a la búsqueda que los originó (vale 30 días).

**El navegador no llama a la API para esto:** manda los eventos a una ruta de
tu tienda, que los reenvía con la IP real del comprador en
`X-Forwarded-For`. El límite de `POST /v2/search/events` es de 300 pedidos
por minuto **por IP**: sin la IP del comprador, todos tus compradores
comparten el cupo de tu servidor. Con el SDK son dos piezas:

```ts
// app/api/hermes/search-events/route.ts (server)
import { createSearchEventsRoute } from '@hermesecommerce/storefront/next';
import { hermes } from '@/lib/hermes';
export const POST = createSearchEventsRoute({ client: hermes }); // siempre 202

// en tus componentes (navegador)
import {
  trackSearch, trackSearchClick, trackSearchAddToCart, trackSearchPurchase,
} from '@hermesecommerce/storefront/search';

trackSearch({ term, origin: 'page', results_count: r.total, attribution_token: r.attribution_token,
  shown_products: r.items.map((p, i) => ({ pg_id: p.pg_id!, position: i + 1 })) });
trackSearchClick({ key: slug, pg_id, position, attribution_token, origin: 'page', term });
trackSearchAddToCart({ key: slug, variant_id, quantity, revenue_cents });  // sólo mide si vino de una búsqueda
trackSearchPurchase({ order_id });  // en la página de gracias, con la orden ya confirmada server-side
```

Los `track*` completan `visitor_id`, `session_id` y `device`, guardan la
atribución en el navegador (localStorage, 30 días) y mandan con `sendBeacon`
(o `fetch` con `keepalive`): sobreviven a que la persona cambie de página.
**Nunca tiran**, igual que la ruta: la medición no puede romper la página.
Sin el SDK, el cuerpo es `{ "events": [ … ] }` (hasta 50 por pedido) y la
respuesta, `202 { "guardados": n, "descartados": m }`.

### En el starter

Los dos templates de `npm create @hermesecommerce/store` ya lo traen: con la
app prendida el header muestra el panel (lo más buscado y destacadas; al
tipear, términos resaltados, categorías y hasta 5 productos; Enter respeta
las redirecciones), `/buscar` usa el buscador nuevo y se miden los cuatro
eventos (`app/api/hermes/search-events`, `app/api/buscador/sugerencias`). Con
la app apagada, `/buscar` busca con el listado y el header queda como
siempre.

---

## 11. Go Personal

Go Personal es una app del App Store de Hermes (`gopersonal`):
personalización (carruseles y recomendaciones por comprador, pop-ups —el de
intención de salida incluido—) y notificaciones push. La marca la prende y
carga su client id desde el admin; la tienda lo lee de `storefront/config`:

```json
"gopersonal": { "sdk_enabled": true, "client_id": "…", "push_enabled": true }
```

Sin la app (o apagada) la clave no viene y la tienda sigue como siempre.
Guardar la config purga el tag `settings`.

Lo que tiene que hacer la tienda (el starter ya lo trae, ver
`components/GoPersonal.tsx`):

1. **Cargar el SDK** con el client id, sin bloquear el render
   (`loadGoPersonal(clientId)` en un `useEffect`).
2. **Mandar los eventos** con los atajos de
   `@hermesecommerce/storefront/gopersonal`:

| Momento | Atajo |
|---|---|
| Cada página (home, categoría, búsqueda, checkout) | `goPersonalPage(goPersonalContextFor(pathname, ROUTES))`, con las rutas de tu tienda: sin ellas, una ruta que no sea la de los templates sale como `unknown`. Las funciones se aceptan desde `@hermesecommerce/storefront` 0.8.0; antes, los prefijos: `{ product: ROUTES.product(''), category: ROUTES.category('') }` |
| Vista de producto (PDP) | `trackGoPersonalProductView(producto.id)` |
| Agregar al carrito | `trackGoPersonalAddToCart({ productId, quantity, price })` (precio unitario en pesos) |
| Cambiar cantidad / quitar | `trackGoPersonalQuantityChange({ productId, from, to, price })` |
| Abrir el carrito | `trackGoPersonalCart(goPersonalCartLines(cart.items))`; al cambiar una línea con el carrito abierto, con `{ page: false }` |
| Compra (vuelta del checkout, con la orden confirmada) | `trackGoPersonalPurchase({ transactionId: order_id })` |
| Login / registro / logout | `goPersonalLogin({ customerId, email })` / `goPersonalLogout()`; si pasa en una Server Action, la cookie de `goPersonalIdentityCookie` + `consumeGoPersonalIdentity()` |

3. **Push**: el service worker tiene que estar en la raíz del dominio
   (`/gp-firebase.js`). Con `createGoPersonalServiceWorkerRoute` en
   `app/gp-firebase.js/route.ts` la tienda lo sirve cuando el push está
   prendido (y 404 cuando no), cacheado un día.

El id del producto es el `id` del catálogo de Hermes: el mismo que lee Go
Personal para armar sus carruseles. Si tu CSP es obligatoria, sumá
`https://*.gopersonal.ai` y `https://*.goshops.ai` (scripts, conexiones, imágenes y estilos) y, para el
opt-in de push, `https://www.gstatic.com` y `https://*.googleapis.com`.

---

## 12. Errores

Siempre JSON, con uno de estos dos formatos:

```json
{ "error": "Sesión de checkout no encontrada" }
```

```json
{ "errors": ["return_url: https y de un dominio permitido para el token", "cart_token: inválido"] }
```

| Status | Cuándo |
|---|---|
| 400 | Pedido mal formado |
| 401 | Falta el token, es inválido o fue revocado (o la sesión del comprador venció) |
| 403 | El token no tiene permiso para eso (scope) |
| 404 | No existe (o la app de la marca está apagada) |
| 409 / 410 | El recurso ya cambió de estado / venció (p. ej. una sesión de checkout usada o vencida) |
| 422 | Validación: mirá `errors` |
| 429 | Rate limit: esperá lo que diga `Retry-After` (segundos) |
| 5xx | Error nuestro: reintentá con backoff; los 500 traen `request_id` para reportarlo |

Excepciones heredadas del storefront de Pow (no cambian en `v2`): el **carrito** contesta sus errores de negocio como
`{ "success": false, "message": "…" }` (p. ej. sin stock, cupón inválido), y
los pasos del **checkout propio** y los **pagos** como
`{ "ok": false, "error": "…", "errors": [...], "next": "…" }`. Cada endpoint
lo tiene documentado en la spec.

## 13. Rate limits

Las lecturas de catálogo y contenido no tienen límite por cliente, pero
cacheálas: es lo que hace rápido a tu storefront. Hay límites por IP en lo
sensible (pueden cambiar; respetá `Retry-After`):

| Endpoint | Límite |
|---|---|
| `POST /v2/users/sign_in` | 120 / 5 min |
| `POST /v2/users/sign_up` | 60 / hora |
| `POST /v2/users/refresh` | 300 / min |
| `POST /v2/users/send_code` | 60 / 10 min |
| `POST /v2/users/verify_code`, `POST /v2/users/google` | 120 / 10 min |
| `GET /v2/users/exists` | 60 / min y 600 / hora |
| `POST /v2/search/events` | 300 / min |
| `POST /v2/product_reviews`, `…/unsubscribe` | 30 / hora |
| `POST /v2/product_reviews/{id}/photos` | 20 / hora |
| `POST /v2/webhook_subscriptions` | 30 / hora por IP y 30 / día por token |
| `POST /v2/webhook_subscriptions/{id}/rotate_secret` | 30 / hora por IP y por token |
| `POST /v2/webhook_subscriptions/{id}/test` | 30 / hora por IP y 10 / hora por token |

La ruleta (`POST /v2/storefront/roulette/spin`) además topea cupones por
visitante: girá desde tu servidor con el token privado y la IP del comprador
en `X-Visitor-IP` (`roulette.spin(body, { visitorIp })` del SDK). Sin el
privado la API no confía en esa IP y ese tope no se aplica.

Si llamás desde tu servidor, todo tu tráfico sale de pocas IPs: para login y
registro reenviá la IP real del comprador en `X-Forwarded-For` desde un proxy
de confianza, o hablá con Pow.

## 14. Versionado

- `v2` es **estable**: sólo cambios aditivos (campos nuevos en las respuestas,
  endpoints nuevos, valores nuevos en enums documentados como abiertos).
  Tu código tiene que ignorar los campos que no conoce.
- Un cambio incompatible (sacar o renombrar un campo, cambiar un tipo o un
  status) sale en `v3`, que convive con `v2` el tiempo que haga falta para
  migrar.
- La spec (`/api/v2/openapi.json`) siempre refleja lo que está en producción.

## 15. Checklist antes de salir a producción

- [ ] El token privado está sólo en variables de entorno del servidor (con
      `hermes deploy` ya va como secreto del worker).
- [ ] Hosteada afuera de Hermes: el privado de producción es uno de la
      tienda (pedido a Pow), no el personal de tu `hermes link`.
- [ ] Con el hosting de Hermes: `hermes domains list` muestra tu dominio
      (www. y checkout.) **activo**, y probaste un rollback en una preview.
- [ ] Tus dominios de producción están cargados en el token público.
- [ ] (Opcional) `hermes mail-domains list` muestra tu dominio de mail
      **verificado** y el remitente elegido (`hermes mail-sender set …`);
      si no, los mails salen de Pow con el nombre de tu marca.
- [ ] La página de "gracias" consulta `GET /v2/checkout_sessions/{id}` (no
      confía en la query).
- [ ] El endpoint de webhooks verifica firma, timestamp e `id` repetido, y
      contesta 2xx en menos de 10 s. Probado con `…/test`.
- [ ] El catálogo y el contenido están cacheados por tags (`x-cache-tags`)
      con TTL de red de seguridad, y suscriptos a `storefront/revalidate`;
      carrito, cuenta y checkout no se cachean.
- [ ] Hosteada afuera de Hermes: `HERMES_TENANT`, `HERMES_API_URL` y el
      `pst_` están también en el entorno del build (si no, las páginas
      prerenderizadas salen sin datos después de cada deploy).
- [ ] Manejás 401 (token revocado / sesión vencida), 422 y 429.
- [ ] Si la marca tiene el buscador inteligente: mandás los cuatro eventos
      por una ruta de tu servidor con la IP del comprador, y con la app
      apagada `/buscar` sigue andando (búsqueda del listado).
- [ ] Si la marca mide con Google: le pasaste el contenedor (`GTM-…`) a Pow, no
      hay otro GTM pegado a mano, y si cambiaste pantallas siguen sus eventos
      (ver [Google Tag Manager](#google-tag-manager)).
