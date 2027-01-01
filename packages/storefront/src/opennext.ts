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
 * hosting, o la caché apagada) nada se guarda y la tienda anda igual. Si el
 * hosting no contesta, lo espera una sola visita: las demás siguen sin caché
 * hasta que vuelva.
 */

import {
  SinRespuesta,
  conTope,
  contexto,
  hosting,
  pedido,
  purgarEnElHosting,
  type Hosting,
  type Marca,
} from './hosting';

declare const process: { env: Record<string, string | undefined> };

type Tipo = 'cache' | 'fetch' | 'composable';

/** Una entrada como la arma OpenNext (sólo lo que se mira acá). */
interface Valor {
  revalidate?: number | false;
  tags?: string[];
  meta?: { status?: number; headers?: Record<string, unknown> };
}

interface Copia {
  value: Valor;
  lastModified: number;
}

/** Si el hosting no contesta en esto, se sigue sin caché. */
const TOPE_MS = 1_000;
/** Lo que puede esperar una visita al hosting, sumando todo. */
const TOPE_POR_VISITA_MS = 2_000;
/** Para lo que se hace por detrás. */
const TOPE_POR_DETRAS_MS = 5_000;
/** Contesta, pero tan lento que conviene armar la página: a las `LENTAS_SEGUIDAS`, es como si no contestara. */
const LENTO_MS = 500;
const LENTAS_SEGUIDAS = 5;
/** Con el hosting caído, cada cuánto se prueba (por detrás) si volvió. */
const SONDA_MS = 10_000;
/** Hasta cuándo se cree lo leído de un tag; pasada la mitad se refresca por detrás. */
const TAGS_MS = 10_000;
/** Cuánto más se guarda un dato vencido, para servirlo mientras se pide el nuevo. */
const DATO_VENCIDO_S = 600;
const DIA_S = 86_400;
/** Una página armada con la API caída se vuelve a intentar enseguida. */
const REINTENTO_S = 15;
/** Un 404 o una redirección no se guardan en el hosting: se pueden inventar infinitas direcciones. */
const SIN_PAGINA_S = 60;

const despues = (p: Promise<unknown>) => {
  const callada = p.catch((e: unknown) => avisar('por detrás', e));
  contexto().ctx?.waitUntil(callada);
};
const avisar = (que: string, e: unknown) =>
  console.error(`[hermes] caché (${que}):`, e instanceof Error ? e.message : e);

// ------------------------------------------------- apagada, o sin respuesta

/** Apagada desde el hosting: no se usa ni se guarda ninguna copia, y se vuelve a preguntar después de esto. */
let apagadaHasta = 0;
/** El hosting no contestó: igual que apagada, y nadie más lo espera hasta que una sonda diga que volvió. */
let caida = false;
let proximaSonda = 0;
let lentas = 0;

function sinCache(): boolean {
  if (caida && Date.now() >= proximaSonda) {
    proximaSonda = Date.now() + SONDA_MS;
    const h = hosting();
    if (h)
      despues(
        conTope(h.estados([]), LENTO_MS).then((e) => {
          caida = false;
          if (!e) apagar();
        }),
      );
  }
  return caida || Date.now() < apagadaHasta;
}

function apagar() {
  apagadaHasta = Date.now() + TAGS_MS;
  conocidos.clear();
}

function darPorCaido() {
  lentas = 0;
  if (caida) return;
  caida = true;
  proximaSonda = Date.now() + SONDA_MS;
}

/** Si no contesta, se anota: que esta visita y las que siguen no lo esperen de nuevo. */
async function vigilar<T>(p: Promise<T>, ms: number): Promise<T> {
  try {
    return await conTope(p, ms);
  } catch (e) {
    if (e instanceof SinRespuesta) darPorCaido();
    throw e;
  }
}

/** Algo del hosting que la visita está esperando: con tope por vez y en total. */
async function enLaVisita<T>(p: Promise<T>): Promise<T> {
  const v = pedido();
  if (!v) return vigilar(p, TOPE_MS);
  const e = (v.hermesEspera ??= { gastado: 0, abiertas: 0, desde: 0 });
  // Las que van a la vez se esperan una sola vez.
  if (e.abiertas++ === 0) e.desde = Date.now();
  const llevaba = e.gastado + Date.now() - e.desde;
  const antes = Date.now();
  try {
    const r = await vigilar(p, Math.max(1, Math.min(TOPE_MS, TOPE_POR_VISITA_MS - llevaba)));
    lentas = Date.now() - antes > LENTO_MS ? lentas + 1 : 0;
    if (lentas >= LENTAS_SEGUIDAS) darPorCaido();
    return r;
  } finally {
    if (--e.abiertas === 0) e.gastado += Date.now() - e.desde;
  }
}

// ------------------------------------------------------------------- tags

type Estado = { stale: number | null; expire: number | null };
/** Lo último que se supo de cada tag en esta instancia, y cuándo se preguntó. */
const conocidos = new Map<string, Estado & { en: number; refrescando?: number }>();

async function preguntar(tags: string[], esperar: typeof enLaVisita): Promise<void> {
  const h = hosting();
  if (!h || !tags.length) return;
  // La hora de la pregunta y no la de la respuesta: una purga pudo llegar en el medio.
  const en = Date.now();
  const estados = await esperar(h.estados(tags));
  if (!estados) return apagar();
  const r = new Map(estados.map(([t, stale, expire]) => [t, { stale, expire }]));
  if (conocidos.size > 5_000) conocidos.clear();
  for (const t of tags)
    if ((conocidos.get(t)?.en ?? 0) <= en) conocidos.set(t, { ...(r.get(t) ?? { stale: null, expire: null }), en });
}

/** El estado de esos tags. Tira si el hosting no contesta. */
async function estadosDe(tags: string[]): Promise<Estado[]> {
  const ahora = Date.now();
  const edad = (t: string) => ahora - (conocidos.get(t)?.en ?? 0);
  const p = pedido();
  // Al rearmar una página nadie espera: se pregunta de nuevo, así sale bien de una.
  const cree = p?.isISRRevalidation ? Math.min(TAGS_MS, ahora - (p.hermesInicio ?? ahora) + 1) : TAGS_MS;
  const faltan = tags.filter((t) => edad(t) >= cree);
  if (faltan.length) await preguntar(faltan, enLaVisita);
  else {
    const porVencer = tags.filter((t) => edad(t) >= TAGS_MS / 2 && ahora - (conocidos.get(t)!.refrescando ?? 0) >= 1_000);
    // Se anota para que otra visita no pregunte lo mismo.
    for (const t of porVencer) conocidos.get(t)!.refrescando = ahora;
    if (porVencer.length) despues(preguntar(porVencer, (p) => vigilar(p, TOPE_MS)));
  }
  const estados = tags.flatMap((t) => conocidos.get(t) ?? []);
  // Lo que se arme con esto vale hasta donde se preguntó: de una purga más nueva
  // esta instancia todavía no sabe.
  if (p) for (const e of estados) p.hermesTags = Math.min(p.hermesTags ?? Infinity, e.en);
  return estados;
}

const vencido = (e: Estado, desde: number) =>
  e.expire !== null && e.expire <= Date.now() && e.expire > desde;
const viejo = (e: Estado, desde: number) => e.stale !== null && e.stale >= desde;

/** Sin respuesta del hosting no se sabe si se purgó: se arma de nuevo, no se muestra algo viejo. */
async function algunTag(tags: string[], cumple: (e: Estado) => boolean): Promise<boolean> {
  if (!tags.length || !hosting()) return false;
  if (sinCache()) return true;
  try {
    return (await estadosDe([...new Set(tags)])).some(cumple) || sinCache();
  } catch (e) {
    avisar('tags', e);
    return true;
  }
}

const tagCache = {
  name: 'hermes',
  mode: 'nextMode' as const,
  async getLastRevalidated(tags: string[]): Promise<number> {
    if (!hosting() || sinCache()) return 0;
    const e = await estadosDe(tags).catch(() => []);
    return Math.max(0, ...e.map((x) => x.stale ?? x.expire ?? 0));
  },
  hasBeenRevalidated: (tags: string[], desde = Date.now()) => algunTag(tags, (e) => vencido(e, desde)),
  isStale: (tags: string[], desde = Date.now()) => algunTag(tags, (e) => viejo(e, desde)),
  async writeTags(tags: Array<string | Marca>): Promise<void> {
    if (!hosting()) return;
    const ahora = Date.now();
    const marcas = tags.map((t) => (typeof t === 'string' ? { tag: t, expire: ahora } : t));
    // Lo que ya purgó el webhook, antes de contestar, no se purga de nuevo.
    const hechos = pedido()?.hermesPurgados ?? [];
    await purgarEnElHosting(marcas.filter((m) => !hechos.includes(m.tag)));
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

const seVencio = ({ value: { revalidate }, lastModified }: Copia) =>
  typeof revalidate === 'number' && Date.now() >= lastModified + revalidate * 1000;
const sePurgo = (c: Copia) =>
  algunTag(tagsDe(c.value), (e) => vencido(e, c.lastModified) || viejo(e, c.lastModified));

/** La copia del centro de datos; si no está o venció, la del hosting (otro ya la pudo rearmar). */
async function leerPagina(h: Hosting, key: string): Promise<Copia | null> {
  const { clave, url } = await claveDe(key, 'cache');
  const cerca = await conTope(delColo(url), TOPE_MS).catch(() => null);
  const purgada = cerca !== null && (await sePurgo(cerca));
  if (cerca && !purgada && !seVencio(cerca)) return cerca;
  if (sinCache()) return cerca;
  const r = await enLaVisita(h.leer(clave)).catch((e: unknown) => (avisar('leer', e), undefined));
  // Purgada, y el hosting ya no la tiene: se dio de baja desde otro centro de datos.
  if (r === null && purgada) return null;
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
  const c = await conTope(delColo(url), TOPE_MS).catch(() => null);
  if (!c) return null;
  return (await sePurgo(c)) ? null : c;
}

async function guardar(h: Hosting, key: string, value: Valor, tipo: Tipo, en: number, falla: boolean): Promise<void> {
  if (tipo !== 'cache') {
    const { url } = await claveDe(key, 'fetch');
    const vida = typeof value.revalidate === 'number' ? value.revalidate + DATO_VENCIDO_S : DIA_S;
    return alColo(url, JSON.stringify(value), en, vida);
  }
  const { clave, url } = await claveDe(key, 'cache');
  const status = value.meta?.status ?? 200;
  if (status !== 200) {
    // Con un error no se sabe si la página se dio de baja: queda la que había.
    if (falla || status >= 500) return;
    // La que se guardó cuando existía no puede volver.
    await h.borrar(clave);
    return alColo(url, JSON.stringify(value), en, SIN_PAGINA_S);
  }
  let pagina = value;
  if (falla) {
    // La API falló mientras se armaba: puede faltarle algo. Si hay una
    // anterior se sigue sirviendo ésa; si no, ésta por un ratito.
    if (await leerPagina(h, key)) return;
    pagina = { ...value, revalidate: REINTENTO_S };
  }
  const texto = JSON.stringify(pagina);
  await Promise.all([
    h.guardar(clave, texto, { en, ruta: rutaDeLaClave(key), tags: tagsDe(pagina) }),
    alColo(url, texto, en, DIA_S),
  ]);
}

const incrementalCache = {
  name: 'hermes',
  async get(key: string, tipo: Tipo = 'cache'): Promise<Copia | null> {
    const h = hosting();
    const p = pedido();
    if (p) p.hermesInicio ??= Date.now();
    if (!h || sinCache()) return null;
    try {
      const copia = tipo === 'cache' ? await leerPagina(h, key) : await leerDato(key);
      return sinCache() ? null : copia;
    } catch (e) {
      avisar('leer', e);
      return null;
    }
  },
  /** Por detrás: nadie espera a que se guarde. */
  async set(key: string, value: Valor, tipo: Tipo = 'cache'): Promise<void> {
    const h = hosting();
    if (!h || sinCache()) return;
    const p = pedido();
    // La hora en que EMPEZÓ a armarse, o la de lo más viejo que se creyó de un
    // tag: una purga posterior la vence, aunque esta instancia no se haya enterado.
    const en = Math.min(p?.hermesInicio ?? Date.now(), p?.hermesTags ?? Infinity);
    despues(vigilar(guardar(h, key, value, tipo, en, p?.hermesFalla === true), TOPE_POR_DETRAS_MS));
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
    if (sinCache()) return;
    const aviso = hosting()?.revalidar({ host, ruta: url, llave: process.env.NEXT_PREVIEW_MODE_ID });
    if (aviso) despues(conTope(aviso, TOPE_POR_DETRAS_MS));
  },
};

/** Lo que va en `defineCloudflareConfig(…)`. */
export function hermesCache() {
  return { incrementalCache, tagCache, queue };
}
