/**
 * `@hermesecommerce/storefront/opennext` — la caché de una tienda Next.js
 * publicada con `hermes deploy`.
 *
 * ```ts
 * // open-next.config.ts
 * import { defineCloudflareConfig } from '@opennextjs/cloudflare';
 * import { hermesCache } from '@hermesecommerce/storefront/opennext';
 * export default defineCloudflareConfig(hermesCache());
 * ```
 *
 *  - Las páginas estáticas (la home, las landings) se guardan en el hosting de
 *    Hermes y se sirven sin volver a armarlas. Al vencer, o cuando llega una
 *    purga, se sirve la copia anterior mientras se rearma por detrás.
 *  - Los datos (cada `fetch` cacheable) se guardan en el centro de datos de
 *    Cloudflare que atiende la visita.
 *  - Los tags que purga el webhook `storefront/revalidate` valen para todas las
 *    copias, en todos lados, en unos 10 segundos.
 *
 * El hosting pone el binding `HERMES_CACHE`. Sin él (`hermes preview`, otro
 * hosting, o la caché apagada) nada se guarda y la tienda anda igual.
 */

declare const process: { env: Record<string, string | undefined> };

/** Lo que el hosting le ofrece a la tienda. */
interface Hosting {
  leer(clave: string): Promise<{ texto: string; en: number } | null>;
  guardar(clave: string, texto: string, datos: { en: number; ruta: string; tags: string[] }): Promise<boolean>;
  borrar(clave: string): Promise<void>;
  /** Sólo los tags que se purgaron alguna vez. null = caché apagada. */
  estados(tags: string[]): Promise<Array<[string, number | null, number | null]> | null>;
  purgar(marcas: Marca[], llave?: string): Promise<number>;
  revalidar(m: { host: string; ruta: string; llave?: string }): Promise<void>;
}

interface Marca {
  tag: string;
  stale?: number;
  expire?: number;
}

type Tipo = 'cache' | 'fetch' | 'composable';

/** Una entrada como la arma OpenNext (sólo lo que se mira acá). */
interface Valor {
  revalidate?: number | false;
  tags?: string[];
  meta?: { headers?: Record<string, unknown> };
}

interface Copia {
  value: Valor;
  lastModified: number;
}

/** Si el hosting no contesta en esto, se sigue sin caché. */
const TOPE_MS = 1_000;
/** Hasta cuándo se cree lo leído de un tag; pasada la mitad se refresca por detrás. */
const TAGS_MS = 10_000;
/** Cuánto más se guarda un dato vencido, para servirlo mientras se pide el nuevo. */
const DATO_VENCIDO_S = 600;
const DIA_S = 86_400;
/** Una página armada con la API caída se vuelve a intentar enseguida. */
const REINTENTO_S = 15;

const CONTEXTO = Symbol.for('__cloudflare-context__');
const g = globalThis as unknown as Record<string | symbol, unknown>;

interface Contexto {
  env?: Record<string, unknown>;
  ctx?: { waitUntil(p: Promise<unknown>): void };
}

const contexto = (): Contexto => (g[CONTEXTO] as Contexto | undefined) ?? {};
const hosting = (): Hosting | undefined => contexto().env?.HERMES_CACHE as Hosting | undefined;
const despues = (p: Promise<unknown>) => {
  const callada = p.catch((e: unknown) => avisar('por detrás', e));
  contexto().ctx?.waitUntil(callada);
};
const avisar = (que: string, e: unknown) =>
  console.error(`[hermes] caché (${que}):`, e instanceof Error ? e.message : e);

/** Lo que OpenNext recuerda de cada pedido. Sirve para saber cuándo empezó. */
interface Pedido {
  hermesInicio?: number;
  hermesFalla?: boolean;
}
const pedido = (): Pedido | undefined =>
  (g.__openNextAls as { getStore?: () => Pedido | undefined } | undefined)?.getStore?.();

async function conTope<T>(p: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, no) => {
        reloj = setTimeout(() => no(new Error(`sin respuesta en ${TOPE_MS} ms`)), TOPE_MS);
      }),
    ]);
  } finally {
    clearTimeout(reloj);
  }
}

// ------------------------------------------------------------------- tags

type Estado = { stale: number | null; expire: number | null };
/** Lo último que se supo de cada tag en esta instancia. */
const conocidos = new Map<string, Estado & { en: number }>();
/** Apagada desde el hosting: no se usa ni se guarda ninguna copia, y se vuelve a preguntar después de esto. */
let apagadaHasta = 0;
const apagada = () => Date.now() < apagadaHasta;

async function preguntar(tags: string[]): Promise<void> {
  const h = hosting();
  if (!h || !tags.length) return;
  const estados = await conTope(h.estados(tags));
  const en = Date.now();
  if (!estados) {
    apagadaHasta = en + TAGS_MS;
    conocidos.clear();
    return;
  }
  const r = new Map(estados.map(([t, stale, expire]) => [t, { stale, expire }]));
  if (conocidos.size > 5_000) conocidos.clear();
  for (const t of tags) conocidos.set(t, { ...(r.get(t) ?? { stale: null, expire: null }), en });
}

/** El estado de esos tags. Tira si el hosting no contesta. */
async function estadosDe(tags: string[]): Promise<Estado[]> {
  const ahora = Date.now();
  const edad = (t: string) => ahora - (conocidos.get(t)?.en ?? 0);
  const faltan = tags.filter((t) => edad(t) >= TAGS_MS);
  if (faltan.length) await preguntar(faltan);
  else {
    const porVencer = tags.filter((t) => edad(t) >= TAGS_MS / 2);
    // Se corre la hora para que otra visita no pregunte lo mismo.
    for (const t of porVencer) conocidos.get(t)!.en = ahora - TAGS_MS / 2 + 1_000;
    if (porVencer.length) despues(preguntar(porVencer));
  }
  return tags.flatMap((t) => conocidos.get(t) ?? []);
}

const vencido = (e: Estado, desde: number) =>
  e.expire !== null && e.expire <= Date.now() && e.expire > desde;
const viejo = (e: Estado, desde: number) => e.stale !== null && e.stale >= desde;

/** Sin respuesta del hosting no se sabe si se purgó: se arma de nuevo, no se muestra algo viejo. */
async function algunTag(tags: string[], cumple: (e: Estado) => boolean): Promise<boolean> {
  if (!tags.length || !hosting()) return false;
  if (apagada()) return true;
  try {
    return (await estadosDe([...new Set(tags)])).some(cumple) || apagada();
  } catch (e) {
    avisar('tags', e);
    return true;
  }
}

const tagCache = {
  name: 'hermes',
  mode: 'nextMode' as const,
  async getLastRevalidated(tags: string[]): Promise<number> {
    if (!hosting()) return 0;
    const e = await estadosDe(tags).catch(() => []);
    return Math.max(0, ...e.map((x) => x.stale ?? x.expire ?? 0));
  },
  hasBeenRevalidated: (tags: string[], desde = Date.now()) => algunTag(tags, (e) => vencido(e, desde)),
  isStale: (tags: string[], desde = Date.now()) => algunTag(tags, (e) => viejo(e, desde)),
  async writeTags(tags: Array<string | Marca>): Promise<void> {
    const h = hosting();
    if (!h) return;
    const ahora = Date.now();
    const marcas = tags.map((t) => (typeof t === 'string' ? { tag: t, expire: ahora } : t));
    const purgar = () => h.purgar(marcas, process.env.NEXT_PREVIEW_MODE_ID);
    // Una purga que se pierde es un precio viejo: se intenta dos veces.
    await purgar().catch(purgar);
    for (const m of marcas) conocidos.set(m.tag, { stale: m.stale ?? null, expire: m.expire ?? null, en: ahora });
  },
};

// ----------------------------------------------------------------- entradas

const COPIAS = 'hermes-tienda';
const abrir = () => caches.open(COPIAS);

async function claveDe(key: string, tipo: Tipo): Promise<{ clave: string; url: string }> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${tipo}:${key}`));
  const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const build = (process.env.OPEN_NEXT_BUILD_ID ?? 'build').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
  const clave = `${build}/${hash}`;
  // El deploy en la clave: volver a una versión anterior no revive sus copias.
  return { clave, url: `https://cache.invalid/${contexto().env?.HERMES_DEPLOYMENT_ID ?? 0}/${clave}` };
}

const tagsDe = (v: Valor): string[] => {
  const delHeader = v.meta?.headers?.['x-next-cache-tags'];
  return typeof delHeader === 'string' ? delHeader.split(',') : (v.tags ?? []);
};

/** `…/$/pages/x` → `/pages/x`; `/index` → `/`. */
export function rutaDeLaClave(key: string): string {
  const r = key.replace(/^\/?route-cache\/[A-Z_]+\/[0-9a-f]{64}\/\$(?=\/)/, '');
  const ruta = r.startsWith('/') ? r : `/${r}`;
  return ruta === '/index' ? '/' : ruta.replace(/^\/index(?=\/index(\/|$))/, '');
}

const comoCopia = (texto: string, en: number): Copia => ({ value: JSON.parse(texto) as Valor, lastModified: en });

async function delColo(url: string): Promise<Copia | null> {
  const r = await (await abrir()).match(url);
  return r ? comoCopia(await r.text(), Number(r.headers.get('x-en'))) : null;
}

async function alColo(url: string, texto: string, en: number, segundos: number): Promise<void> {
  await (await abrir()).put(
    url,
    new Response(texto, { headers: { 'cache-control': `max-age=${segundos}`, 'x-en': String(en) } }),
  );
}

async function sigueFresca(c: Copia): Promise<boolean> {
  const { revalidate } = c.value;
  if (typeof revalidate === 'number' && Date.now() >= c.lastModified + revalidate * 1000) return false;
  return !(await algunTag(tagsDe(c.value), (e) => vencido(e, c.lastModified) || viejo(e, c.lastModified)));
}

/** La copia del centro de datos; si no está o venció, la del hosting (otro ya la pudo rearmar). */
async function leerPagina(h: Hosting, key: string): Promise<Copia | null> {
  const { clave, url } = await claveDe(key, 'cache');
  const cerca = await conTope(delColo(url)).catch(() => null);
  if (cerca && (await sigueFresca(cerca))) return cerca;
  const r = await conTope(h.leer(clave)).catch((e: unknown) => (avisar('leer', e), null));
  if (!r || (cerca && r.en <= cerca.lastModified)) return cerca;
  despues(alColo(url, r.texto, r.en, DIA_S));
  return comoCopia(r.texto, r.en);
}

/**
 * Un dato purgado se vuelve a pedir en el momento: si se usara el viejo, la
 * página que se está rearmando por la purga saldría igual que antes.
 */
async function leerDato(key: string): Promise<Copia | null> {
  const { url } = await claveDe(key, 'fetch');
  const c = await conTope(delColo(url)).catch(() => null);
  if (!c) return null;
  const purgado = await algunTag(tagsDe(c.value), (e) => vencido(e, c.lastModified) || viejo(e, c.lastModified));
  return purgado ? null : c;
}

const incrementalCache = {
  name: 'hermes',
  async get(key: string, tipo: Tipo = 'cache'): Promise<Copia | null> {
    const h = hosting();
    if (!h || apagada()) return null;
    const p = pedido();
    if (p) p.hermesInicio ??= Date.now();
    try {
      const copia = tipo === 'cache' ? await leerPagina(h, key) : await leerDato(key);
      return apagada() ? null : copia;
    } catch (e) {
      avisar('leer', e);
      return null;
    }
  },
  async set(key: string, value: Valor, tipo: Tipo = 'cache'): Promise<void> {
    const h = hosting();
    if (!h || apagada()) return;
    const p = pedido();
    // La hora en que EMPEZÓ a armarse: una purga que llega en el medio la vence.
    const en = p?.hermesInicio ?? Date.now();
    try {
      if (tipo !== 'cache') {
        const { url } = await claveDe(key, 'fetch');
        const vida = typeof value.revalidate === 'number' ? value.revalidate + DATO_VENCIDO_S : DIA_S;
        return await alColo(url, JSON.stringify(value), en, vida);
      }
      let pagina = value;
      if (p?.hermesFalla) {
        // La API falló mientras se armaba: puede faltarle algo. Si hay una
        // anterior se sigue sirviendo ésa; si no, ésta por un ratito.
        if (await leerPagina(h, key)) return;
        pagina = { ...value, revalidate: REINTENTO_S };
      }
      const texto = JSON.stringify(pagina);
      const { clave, url } = await claveDe(key, 'cache');
      await Promise.all([
        h.guardar(clave, texto, { en, ruta: rutaDeLaClave(key), tags: tagsDe(pagina) }),
        alColo(url, texto, en, DIA_S),
      ]);
    } catch (e) {
      avisar('guardar', e);
    }
  },
  async delete(key: string): Promise<void> {
    const { clave, url } = await claveDe(key, 'cache');
    await Promise.all([hosting()?.borrar(clave), abrir().then((c) => c.delete(url))]).catch((e: unknown) => avisar('borrar', e));
  },
};

// -------------------------------------------------------------------- cola

const queue = {
  name: 'hermes',
  /** Una página que se sirvió vieja: el hosting la vuelve a pedir, una vez aunque avisen muchos. */
  async send(m: { MessageBody: { host: string; url: string } }): Promise<void> {
    const { host, url } = m.MessageBody;
    const aviso = hosting()?.revalidar({ host, ruta: url, llave: process.env.NEXT_PREVIEW_MODE_ID });
    if (aviso) despues(aviso);
  },
};

/** Lo que va en `defineCloudflareConfig(…)`. */
export function hermesCache() {
  return { incrementalCache, tagCache, queue };
}
