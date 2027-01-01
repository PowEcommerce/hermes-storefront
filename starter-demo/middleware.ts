// Tres cosas, antes de que Next elija la página:
//
//  1. Una sola URL por página: plural, sin barra final y con la paginación en la
//     ruta. Un 308 en un solo salto (lib/urls.ts).
//  2. Las URLs de un sitio anterior: si la ruta NO es de esta tienda —iba a dar 404—
//     se pregunta a Hermes a dónde va y se responde 301 o 410; si Hermes no
//     contesta, 503 (nunca un 404 de más). En las páginas de la tienda no se
//     consulta nada, salvo la lista de las dadas de baja (lib/bajas.ts) y si se mudó
//     una categoría que trae una campaña.
//  3. Una categoría con filtros u orden la dibuja otra página, sin que cambie la
//     dirección: así la de sin filtros sale guardada. También la que va a
//     redirigir y trae los parámetros de una campaña, para no perderlos.
//
// Es `middleware.ts` y no `proxy.ts` a propósito: el runtime edge es el que
// soporta OpenNext en Cloudflare (`proxy.ts` corre en Node, experimental ahí).
import { NextResponse, type NextRequest } from 'next/server';
import { ipDeLaVisita } from '@/lib/api-directa';
import { estaDadaDeBaja } from '@/lib/bajas';
import { cambiaLaPagina, conCacheDelBorde, conMedicion, pedirRedireccion, tieneMedicion, urlAConsultar, type Redireccion } from '@/lib/redirecciones';
import { bienCodificada, esRuido, esRutaPropia, rutaConFiltros, slugDe, urlDefinitiva } from '@/lib/urls';

export const config = {
  // `/gtg` la atiende el hosting de Hermes (Google Tag Gateway), no la tienda.
  matcher: ['/((?!_next/|api/|checkout(?:/|$)|gtg(?:/|$)|rails-api/).*)'],
};

export async function middleware(req: NextRequest): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return NextResponse.next();
  const { pathname, search } = req.nextUrl;

  // Mal codificada (`/productos/%E0`): Next no la puede leer y contestaría un 500.
  if (!seLee(pathname)) return pagina(400, 'Esta dirección no es válida', { 'Cache-Control': 'no-store' });

  const definitiva = urlDefinitiva(pathname, search);
  if (definitiva) return redirigir(req, definitiva, 308);
  if (esRuido(pathname)) return NextResponse.next();
  if (esRutaPropia(pathname)) {
    if (await estaDadaDeBaja(pathname)) return paginaDadaDeBaja();
    const laDeCadaVisita = rutaConFiltros(pathname);
    return laDeCadaVisita && (cambiaLaPagina(search) || !bienCodificada(pathname) || (await perderiaLaMedicion(req)))
      ? dibujarCon(req, laDeCadaVisita + search)
      : NextResponse.next();
  }

  let r: Redireccion | null;
  try {
    const url = urlAConsultar(pathname, search);
    r = await conCacheDelBorde(url, () => pedirRedireccion(url, { cache: 'no-store' }, ipDeLaVisita(req.headers)));
  } catch (e) {
    // No se sabe si la página se mudó: un 404 la sacaría de Google.
    console.error('[hermes] redirecciones:', e instanceof Error ? e.message : e);
    return pagina(503, 'Volvé a probar en un momento', { 'Cache-Control': 'no-store', 'Retry-After': '120' });
  }
  if (!r) return NextResponse.next();
  return r.status === 410 ? paginaDadaDeBaja() : redirigir(req, conMedicion(r.location, search), 301);
}

/**
 * La categoría guardada no lee la query: si redirige (se mudó, o se pidió con
 * otras mayúsculas), lo hace sin los parámetros de campaña de la visita.
 */
async function perderiaLaMedicion(req: NextRequest): Promise<boolean> {
  const { pathname, search } = req.nextUrl;
  if (!tieneMedicion(search)) return false;
  const ruta = slugDe(pathname.replace(/\/pagina\/.*/, ''));
  if (ruta !== ruta.toLowerCase()) return true;
  const url = urlAConsultar(ruta, '');
  // Si Hermes no contesta, la categoría se muestra igual y no se insiste.
  const r = await conCacheDelBorde(url, () => pedirRedireccion(url, { cache: 'no-store' }, ipDeLaVisita(req.headers)).catch(() => null));
  return r?.status === 301;
}

/** La dibuja otra ruta de la tienda, sin que cambie la dirección. */
function dibujarCon(req: NextRequest, ruta: string): Response {
  const url = new URL(ruta, req.url);
  // Con otro host sería un pedido hacia afuera, a la misma tienda.
  url.host = req.headers.get('host') ?? url.host;
  return NextResponse.rewrite(url);
}

function seLee(ruta: string): boolean {
  try {
    decodeURIComponent(ruta);
    return true;
  } catch {
    return false;
  }
}

function redirigir(req: NextRequest, a: string, status: 301 | 308): Response {
  const res = NextResponse.redirect(new URL(a, req.url), status);
  // Sin esto una redirección permanente queda para siempre en el navegador,
  // aunque la marca la corrija.
  res.headers.set('Cache-Control', 'public, max-age=3600');
  return res;
}

const paginaDadaDeBaja = () => pagina(410, 'Esta página ya no existe', { 'Cache-Control': 'public, max-age=3600' });

function pagina(status: number, titulo: string, headers: Record<string, string>): Response {
  return new Response(
    `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${titulo}</title><style>body{font-family:system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0;padding:16px;text-align:center}a{color:inherit}</style></head><body><h1>${titulo}</h1><p><a href="/">Ir al inicio</a></p></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers } },
  );
}
