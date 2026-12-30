// La forma única de cada URL de la tienda. Funciones puras, sin imports: las
// usan el middleware (edge), las páginas y los tests.

/** Origen ficticio para resolver rutas. */
const BASE = 'https://tienda.invalid';

/**
 * Las rutas que esta tienda atiende. El middleware consulta las redirecciones
 * de URLs viejas en TODO lo demás (lo que iba a dar 404). Si agregás una
 * página en `app/`, sumala acá: test/urls.test.ts falla si te la olvidás.
 *
 * El backoffice (app «Redirecciones») usa esta misma regla para no dejar cargar
 * una redirección que nunca se aplicaría. Las que ya están son las de todas las
 * tiendas: no las saques, y si sumás una, ahí no se van a aplicar redirecciones.
 */
const PROPIAS = [
  /^\/$/,
  /^\/(buscar|carrito|cuenta|checkout|api|rails-api)(\/|$)/,
  /^\/ordenes\/[^/]+\/recuperar$/,
  /^\/(home|categoria)\/preview$/,
  /^\/(info|pages|productos)\/[^/]+$/,
  /^\/categorias\/[^/]+(\/pagina\/[^/]+)?$/,
  /^\/categorias-con-filtros\/[^/]+\/[^/]+$/, // interna: ver `rutaConFiltros`
  /^\/(robots\.txt|sitemap[\w-]*\.xml|gp-firebase\.js|icon\.svg|favicon\.ico)$/,
];
export const esRutaPropia = (ruta: string) => PROPIAS.some((r) => r.test(ruta));

/**
 * Pedidos que nunca son una página vieja de la tienda (archivos, escaneos de
 * bots): van derecho al 404, sin consultar nada. También es la regla del
 * backoffice: ver `PROPIAS`.
 */
export const esRuido = (ruta: string) =>
  ruta.length > 600 || /\.(?!html?$)[a-z0-9]{1,6}$/i.test(ruta) || /^\/(\.|wp-|cgi-bin|_next|\.well-known)/i.test(ruta);

/**
 * El slug de un `params` de Next, que llega como está en la URL (`pa%C3%B1uelo`):
 * el SDK y `ROUTES` lo codifican ellos, y dos veces es otra página.
 */
export function slugDe(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}

/**
 * ¿Está escrita como la escribe la tienda? `/categorias/%6Aeans` es la misma
 * página que `/categorias/jeans`: no puede dejar otra copia guardada.
 */
export const bienCodificada = (ruta: string): boolean =>
  ruta.split('/').every((t) => encodeURIComponent(slugDe(t)) === t.replace(/%[0-9a-f]{2}/gi, (x) => x.toUpperCase()));

/** Un número de página escrito en la URL (1 a 9999), o null. */
export function numeroDePagina(v: string | null | undefined): number | null {
  if (!v || !/^\d{1,4}$/.test(v)) return null;
  return Number(v) || null;
}

/** La ruta de una página de una categoría: la 1 es la categoría misma. */
export const rutaDePagina = (categoria: string, n: number) => (n > 1 ? `${categoria}/pagina/${n}` : categoria);

const CATEGORIA = /^\/categorias\/([^/]+)(?:\/pagina\/([^/]+))?$/;
const CON_FILTROS = /^\/categorias-con-filtros\/([^/]+)\/([^/]+)$/;

/**
 * Quién dibuja una categoría con filtros u orden en la URL (null = no es una
 * categoría). La de siempre se guarda y no los lee.
 *
 *   /categorias/jeans/pagina/2 → /categorias-con-filtros/jeans/2
 */
export function rutaConFiltros(ruta: string): string | null {
  const m = CATEGORIA.exec(ruta);
  return m && `/categorias-con-filtros/${m[1]}/${m[2] ?? '1'}`;
}

/**
 * La URL definitiva de un pedido (`/ruta?query`), o null si ya lo es. Resuelve
 * TODO junto para que la redirección sea un solo salto. El slug queda como vino:
 * hay productos con mayúsculas y la API las distingue. De eso se ocupa la página
 * (`irASlugReal` y `probarEnMinusculas`, en lib/no-encontrada.ts).
 *
 *   /categoria/jeans/?page=2&color=AZUL → /categorias/jeans/pagina/2?color=AZUL
 *   /categorias/mujer/jeans             → /categorias/jeans
 *   /categorias/jeans/pagina/1          → /categorias/jeans
 *   /producto/Remera                    → /productos/Remera
 *   /carrito/                           → /carrito
 */
export function urlDefinitiva(ruta: string, search: string): string | null {
  // La vista previa del editor (lib/preview.ts), no una categoría vieja en singular.
  if (ruta === '/categoria/preview') return null;
  const query = new URLSearchParams(search);
  // La interna, pedida desde afuera, es la categoría.
  let nueva = ruta
    .replace(/\/{2,}/g, '/')
    .replace(/(.)\/+$/, '$1')
    .replace(CON_FILTROS, '/categorias/$1/pagina/$2');
  const m = /^\/(categoria|producto)s?\/(.+)$/i.exec(nueva);

  if (m && m[1].toLowerCase() === 'producto') {
    nueva = `/productos/${m[2].split('/')[0]}`;
  } else if (m) {
    const tramos = m[2].split('/');
    const i = tramos.findIndex((t, k) => k > 0 && t.toLowerCase() === 'pagina');
    const pedida = i > 0 ? tramos[i + 1] : undefined;
    const slug = (i > 0 ? tramos.slice(0, i) : tramos).at(-1)!;
    // `?page=N` es la forma vieja de la paginación; en una categoría nunca queda.
    const deLaQuery = numeroDePagina(query.get('page'));
    query.delete('page');
    if (pedida !== undefined && numeroDePagina(pedida) === null) {
      // /pagina/0, /pagina/abc: no existe. Que la página dé su 404.
      nueva = `/categorias/${slug}/pagina/${pedida}`;
    } else {
      nueva = rutaDePagina(`/categorias/${slug}`, deLaQuery ?? numeroDePagina(pedida) ?? 1);
    }
  } else if (nueva !== ruta && !esRutaPropia(nueva)) {
    // Una barra de más en una página que no existe: no vale una redirección.
    return null;
  }

  // Sólo se reescribe la query si cambió: serializarla de nuevo cambiaría la
  // codificación (`,` → `%2C`) y parecería otra URL.
  const cambioLaQuery = Boolean(m) && new URLSearchParams(search).has('page') && !query.has('page');
  if (nueva === ruta && !cambioLaQuery) return null;
  const q = cambioLaQuery ? query.toString() : search.replace(/^\?/, '');
  return q ? `${nueva}?${q}` : nueva;
}

/** ¿Es una dirección provisoria o local? Nunca puede ser el dominio canónico. */
export function esHostProvisorio(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  return (
    !h.includes('.') ||
    h.startsWith('[') ||
    /^\d+(\.\d+){3}$/.test(h) ||
    /(^|\.)(hermescdn\.app|workers\.dev|pages\.dev|vercel\.app|localhost|invalid|test)$/.test(h)
  );
}

/** `www.marca.com`, `https://www.marca.com/` → `https://www.marca.com`; null si es provisorio o no es un dominio. */
export function origenDe(valor: string | null | undefined): string | null {
  const v = valor?.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return esHostProvisorio(u.host) ? null : `https://${u.host}`;
  } catch {
    return null;
  }
}

/** Un `location` del backend sólo si es una ruta de esta misma tienda. */
export function rutaSegura(location: unknown): string | null {
  if (typeof location !== 'string' || !/^\/(?![/\\])/.test(location) || /[\\\u0000-\u001f]/.test(location)) return null;
  const u = new URL(location, BASE);
  return u.origin === BASE ? `${u.pathname}${u.search}` : null;
}
