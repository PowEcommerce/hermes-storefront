/**
 * Google Tag Manager (con Google Tag Gateway si la tienda está hosteada en
 * Hermes).
 *
 * El contenedor lo carga Hermes en la config de la marca y llega en
 * `GET /api/v2/storefront/config` → `checkout.config.gtm`: es el mismo que usa
 * el checkout hosteado, así la visita y la compra se miden en el mismo lugar.
 * Sin contenedor, `gtmFrom` da null y no se carga nada.
 *
 * Google Tag Gateway: el script de GTM se pide al dominio de la tienda
 * (`/gtg/?id=GTM-…`) y el hosting de Hermes se lo pasa a Google. Con eso se
 * pierden menos mediciones. Si esa ruta falla, la página se lo pide sola a
 * googletagmanager.com. Una tienda hosteada en otro lado no tiene esa ruta: el
 * script sale siempre de Google.
 *
 * Es lógica pura, sin React, Node ni Next: `gtmScript` devuelve el TEXTO de un
 * `<script>` inline, que va al principio del `<body>`.
 *
 * NO PESA EN LA PRIMERA CARGA: GTM recién se pide con el primer gesto de la
 * persona (toque, tecla, mouse o scroll de la página) y cuando el navegador
 * queda libre, o a los 10 segundos si no toca nada. Si llegó de una campaña
 * (`gclid`, `utm_…` en la URL) no espera el gesto: si el primero fuera tocar un
 * link, GTM ya vería la URL siguiente y la campaña se perdería. En `/checkout` se
 * pide enseguida. Lo que se empuje antes a `window.dataLayer` queda en el array y
 * GTM lo procesa al llegar, en orden; si la persona se va antes, se pierde.
 *
 * LOS DEMÁS EVENTOS (ver un producto, agregar al carrito…) están en `gtm-events.ts`.
 *
 * LA COMPRA. Con `return_url`, quien paga vuelve a la tienda sin pasar por la
 * confirmación del checkout: el `purchase` lo manda la tienda, con
 * `gtmPurchaseFrom` (en el servidor) y `trackGtmPurchase` (en el navegador).
 */

import { gtmValue, type GtmItem } from './gtm-events';

export * from './gtm-events';

/** La ruta que atiende el hosting de Hermes. La barra final es obligatoria. */
export const GTM_GATEWAY_PATH = '/gtg/';

/** Va interpolado en un `<script>`: nada que no sea un contenedor. */
const CONTENEDOR = /^GTM-[A-Z0-9]{1,20}$/;

/** Cuánto se espera un gesto antes de cargar GTM igual. */
const TOPE_MS = 10_000;

/** Qué cargar y desde dónde. */
export interface GtmSettings {
  /** El contenedor (`GTM-…`). */
  containerId: string;
  /** `/gtg/` si la tienda está hosteada en Hermes; null = directo de Google. */
  gatewayPath: typeof GTM_GATEWAY_PATH | null;
}

/**
 * La respuesta de `config.get()` (o cualquier cosa) → qué cargar, o null si la
 * marca no tiene contenedor (o no tiene forma de contenedor).
 *
 * `hosted`: la tienda corre en el hosting de Hermes. Ahí siempre está la
 * variable `HERMES_ENVIRONMENT`: `hosted: Boolean(process.env.HERMES_ENVIRONMENT)`.
 */
export function gtmFrom(config: unknown, options: { hosted: boolean }): GtmSettings | null {
  const crudo = (config as { checkout?: { config?: { gtm?: unknown } | null } | null } | null | undefined)?.checkout?.config
    ?.gtm;
  const containerId = typeof crudo === 'string' ? crudo.trim() : '';
  if (!CONTENEDOR.test(containerId)) return null;
  return { containerId, gatewayPath: options.hosted ? GTM_GATEWAY_PATH : null };
}

export interface GtmScriptOptions {
  /** Rutas donde no se mide nada, exactas (p. ej. la vista previa del editor). */
  skipPaths?: string[];
}

/**
 * El snippet oficial de GTM. Con gateway, si el script de la tienda falla
 * (`onerror`) o contesta otra cosa (`onload` sin que GTM se haya anotado en
 * `google_tag_manager`), se pide UNA vez a Google. No puede cargar dos veces.
 */
function snippet({ containerId, gatewayPath }: GtmSettings): string {
  const deGoogle = "'https://www.googletagmanager.com/gtm.js?id='+i+dl";
  const origen = gatewayPath
    ? 'var g=function(){if(w.google_tag_manager&&w.google_tag_manager[i])return;var r=d.createElement(s);r.async=true;' +
      "N&&r.setAttribute('nonce',N);" +
      `r.src=${deGoogle};(d.head||d.documentElement).appendChild(r);};` +
      'j.onerror=function(){j.onload=j.onerror=null;g();};' +
      'j.onload=function(){j.onload=j.onerror=null;(w.google_tag_manager&&w.google_tag_manager[i])||setTimeout(g,2000);};' +
      `j.src='${GTM_GATEWAY_PATH}?id='+i+dl;`
    : `j.src=${deGoogle};`;
  return (
    "(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});" +
    "var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';" +
    `j.async=true;N&&j.setAttribute('nonce',N);${origen}f.parentNode.insertBefore(j,f);` +
    `})(window,document,'script','dataLayer','${containerId}');`
  );
}

/** Un valor adentro de un `<script>` inline: sin `<`, no puede cerrarlo. */
const enScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * El texto del `<script>` inline que carga GTM.
 *
 * ```tsx
 * // Sin el catch, `next build` falla si la API no contesta.
 * const config = await hermes.config.get().catch(() => null);
 * const gtm = gtmFrom(config, { hosted: Boolean(process.env.HERMES_ENVIRONMENT) });
 * {gtm && <script id="gtm" dangerouslySetInnerHTML={{ __html: gtmScript(gtm, { skipPaths: ['/home/preview'] }) }} />}
 * ```
 *
 * Montado dos veces carga una sola, y no carga si el contenedor ya está en la
 * página (`google_tag_manager`), por ejemplo pegado a mano.
 *
 * No carga en `localhost` ni en `*.hermescdn.app` (previews y dirección
 * provisoria), para no ensuciar la medición con pruebas. Para probar ahí,
 * agregá `?gtm_debug=1` a la URL (Tag Assistant ya agrega `gtm_debug`).
 *
 * Con una CSP por `nonce`, ponéselo al `<script>`: el de GTM usa el mismo.
 */
export function gtmScript(settings: GtmSettings, options: GtmScriptOptions = {}): string {
  if (!CONTENEDOR.test(settings.containerId)) return '';
  // ACÁ SE ENGANCHA EL PERMISO DE COOKIES. `cargar` es el único lugar que baja
  // GTM: el aviso, cuando se sume, tiene que envolver este snippet («corré esto
  // recién cuando la persona lo permita») y no tocar nada más.
  const cargar = snippet(settings);
  return (
    '(function(){window.dataLayer=window.dataLayer||[];var L=location,C=document.currentScript,' +
    // El nonce de este mismo <script>: GTM lo necesita en el suyo.
    "N=C&&(C.nonce||C.getAttribute('nonce'))," +
    // Una sola vez por página, aunque el componente quede montado dos veces.
    `I='${settings.containerId}',M=window.__hermesGtm=window.__hermesGtm||{};if(M[I])return;M[I]=1;` +
    `if(${enScript(options.skipPaths ?? [])}.indexOf(L.pathname.replace(/(.)\\/+$/,'$1'))>=0)return;` +
    "if(/^(localhost|127\\.0\\.0\\.1|\\[::1\\])$|\\.hermescdn\\.app$/.test(L.hostname)&&!/[?&]gtm_debug(=|&|$)/.test(L.search))return;" +
    `function ins(){if(window.google_tag_manager&&window.google_tag_manager[I])return;${cargar}}` +
    // El checkout no espera: ahí están las conversiones.
    'if(/^\\/checkout(\\/|$)/.test(L.pathname)){ins();return;}' +
    "var h=false,t=null,e=['pointerdown','touchstart','keydown','scroll','mousemove'];" +
    // El gesto no baja el script: lo pide para cuando el navegador quede libre,
    // así no se pisa con el toque siguiente.
    "function ocio(){if(typeof requestIdleCallback==='function'){requestIdleCallback(ins,{timeout:2000});}else{setTimeout(ins,1);}}" +
    'if(/[?&](gclid|gbraid|wbraid|fbclid|utm_[a-z_]+)=/i.test(L.search)){ocio();return;}' +
    // El scroll de un carrusel que se acomoda solo no es un gesto.
    "function go(v){if(h||(v&&v.type==='scroll'&&v.target!==document))return;h=true;clearTimeout(t);" +
    'for(var k=0;k<e.length;k++){removeEventListener(e[k],go,true);}ocio();}' +
    'for(var k=0;k<e.length;k++){addEventListener(e[k],go,{capture:true,passive:true});}' +
    `t=setTimeout(go,${TOPE_MS});})();`
  );
}

/** Lo que hace falta de la checkout session (`hermes.checkoutSessions.get`). */
export interface GtmPaidSession {
  status: string;
  payment_status: string | null;
  order_id: number | null;
  amount: number | null;
  currency: string | null;
  /** Los cuatro de abajo pueden no venir: sin ellos el evento sale con el total. */
  shipping?: number | null;
  tax?: number | null;
  items?: readonly GtmItem[] | null;
  event_id_purchase?: string | null;
}

/** El evento `purchase` de GA4, listo para el `dataLayer`. */
export interface GtmPurchase {
  event: 'purchase';
  ecommerce: {
    /** `String(order_id)`: el mismo que mandan el checkout y el servidor de Hermes. */
    transaction_id: string;
    value: number;
    currency: string;
    [campo: string]: unknown;
  };
}

/**
 * La checkout session → el `purchase`, o null si no está pagada (pendiente,
 * rechazada, vencida). Va en el SERVIDOR, con la sesión leída con el token
 * privado: nunca con lo que dice la query.
 *
 * `value` es lo pagado por los productos, SIN el envío (que va en `shipping`),
 * como en los demás eventos. Si la sesión no trae `items`, es el total del pedido
 * (`amount`) y el evento va sin productos. Nunca tira.
 */
export function gtmPurchaseFrom(session: GtmPaidSession): GtmPurchase | null {
  try {
    const { status, payment_status, order_id, amount, currency, items } = session;
    if (status !== 'completed' || payment_status !== 'paid') return null;
    if (!order_id || typeof amount !== 'number' || !Number.isFinite(amount) || !currency) return null;
    const transaction_id = String(order_id);
    if (!Array.isArray(items) || !items.length)
      return { event: 'purchase', ecommerce: { transaction_id, value: amount, currency } };
    return {
      event: 'purchase',
      ecommerce: {
        transaction_id,
        affiliation: 'Tienda Online',
        value: gtmValue(items),
        tax: session.tax ?? 0,
        shipping: session.shipping ?? 0,
        currency,
        coupon: null,
        items,
        event_id_purchase: session.event_id_purchase ?? '',
      },
    };
  } catch {
    return null;
  }
}

/** Las compras empujadas en ESTA carga de la página (StrictMode, un efecto que corre de nuevo). */
const empujadas = new Set<string>();

type Guardado = 'localStorage' | 'sessionStorage';
const GUARDADOS: Guardado[] = ['localStorage', 'sessionStorage'];

/**
 * Empuja el `purchase` al `dataLayer` una sola vez por pedido: ni recargar ni
 * abrir la página en otra pestaña lo repiten. Va en el navegador. Devuelve si lo
 * empujó; nunca tira.
 *
 * La marca se guarda recién cuando GTM lo procesó: si la persona se fue antes,
 * sale la próxima vez que abra la página. Es la misma marca que deja la
 * confirmación del checkout, así que si la compra ya se midió ahí no se repite.
 */
export function trackGtmPurchase(purchase: GtmPurchase): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const id = purchase?.ecommerce?.transaction_id;
    if (!id || empujadas.has(id)) return false;
    const clave = `purchase-enviado-${id}`;
    const enCada = (f: (s: Storage) => unknown) =>
      GUARDADOS.some((g) => {
        try {
          return f(window[g]);
        } catch {
          return false; // Sin storage: a lo sumo se repite, y GA4 lo cuenta una vez.
        }
      });
    if (enCada((s) => s.getItem(clave))) return false;
    const w = window as unknown as { dataLayer?: unknown };
    const dataLayer = (w.dataLayer ??= []);
    if (!Array.isArray(dataLayer)) return false;
    dataLayer.push({ ecommerce: null });
    // Antes del push: si un tag tira DESPUÉS de recibirlo, ya salió y no se repite.
    empujadas.add(id);
    dataLayer.push({
      ...purchase,
      eventCallback: () => void enCada((s) => void s.setItem(clave, '1')),
      eventTimeout: 2000,
    });
    return true;
  } catch {
    // Se llama desde la página de gracias: si algo de la medición falla (un tag
    // que tira adentro del push), la compra se tiene que ver igual.
    return false;
  }
}
