// Un slug puede llevar mayúsculas, acentos, ñ o espacios, y la API los distingue
// en todo menos en las categorías. La página pide el que vino, una sola vez
// decodificado, y su canonical es el slug real.
import { HermesApiError } from '@hermesecommerce/storefront';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', logo: null }) }));
const m = vi.hoisted(() => ({ existen: [] as string[], pedidos: [] as string[], caida: false, destino: null as string | null }));
vi.mock('../lib/hermes', async () => {
  const { HermesApiError: Falla } = await import('@hermesecommerce/storefront');
  const falla = (status: number) => new Falla({ status, message: 'x', request: { method: 'GET', path: '/x' } });
  /** La API: distingue mayúsculas; `null` si no existe, o un 404 en el catálogo. */
  const buscar = async (slug: string) => {
    m.pedidos.push(slug);
    if (m.caida) throw falla(0);
    return m.existen.includes(slug) ? slug : null;
  };
  return {
    hermes: {
      config: { get: async () => ({}) },
      content: {
        landing: async (s: string) => (m.destino ? { redirect: { to: m.destino, permanent: false } } : (await buscar(s)) ? { slug: s, title: s, page_blocks: [] } : null),
        staticContent: async (s: string) => ((await buscar(s)) ? { path: s, title: s, html_content: '' } : null),
      },
      catalog: {
        product: async (s: string) => {
          if (await buscar(s)) return { slug: s, title: s };
          throw falla(404);
        },
        filters: async () => null,
        products: async ({ category }: { category: string }) => {
          m.pedidos.push(category);
          if (m.caida) throw falla(0);
          // Como ILIKE: `_` y `%` son comodines.
          const patron = new RegExp(`^${category.replace(/_/g, '.').replace(/%/g, '.*')}$`, 'i');
          const slug = m.existen.find((x) => patron.test(x));
          if (!slug) throw falla(404);
          return { items: [], total: 24, items_per_page: 12, category: { slug, name: slug } };
        },
      },
    },
  };
});

import * as categoria from '../app/categorias/[slug]/page';
import * as conFiltros from '../app/categorias-con-filtros/[slug]/[n]/page';
import * as paginaDeCategoria from '../app/categorias/[slug]/pagina/[n]/page';
import * as info from '../app/info/[path]/page';
import * as landing from '../app/pages/[slug]/page';
import * as producto from '../app/productos/[slug]/page';
import { Plp } from '../components/plp/Plp';

type Pagina = { default: (p: never) => Promise<unknown>; generateMetadata: (p: never) => Promise<{ alternates?: { canonical?: unknown } | null }> };
const PAGINAS: [string, Pagina][] = [
  ['/productos', producto as unknown as Pagina],
  ['/categorias', categoria as unknown as Pagina],
  ['/info', info as unknown as Pagina],
  ['/pages', landing as unknown as Pagina],
];
const props = (param: string, query: Record<string, string> = {}, n?: string) =>
  ({ params: Promise.resolve({ slug: param, path: param, n }), searchParams: Promise.resolve(query) }) as never;
/** A dónde manda la página: la dirección, `404`, o el error. */
const destino = async (p: Pagina, param: string, query?: Record<string, string>, n?: string): Promise<string> => {
  try {
    const dibujo = (await p.default(props(param, query, n))) as { type?: unknown; props?: object };
    // La categoría la dibuja otro componente: el que pide los datos.
    if (dibujo?.type === Plp) await Plp(dibujo.props as Parameters<typeof Plp>[0]);
    return 'dibuja';
  } catch (e) {
    const digest = String((e as { digest?: unknown }).digest ?? '');
    if (/^NEXT_REDIRECT/.test(digest)) return `${digest.split(';').at(-2)} ${digest.split(';').slice(2, -2).join(';')}`;
    if (/404/.test(digest)) return '404';
    return e instanceof HermesApiError ? `error ${e.status}` : String(e);
  }
};
const resolve = vi.fn<(url: string) => unknown>();

beforeEach(() => {
  Object.assign(m, { existen: [], pedidos: [], caida: false, destino: null });
  resolve.mockReset().mockReturnValue(null);
  vi.stubEnv('CANONICAL_HOST', 'https://www.marca.com');
  vi.stubGlobal('fetch', async (u: string, init: RequestInit) => {
    // El tag que purga Hermes cuando la marca carga una redirección.
    expect(init).toMatchObject({ next: { tags: ['redirects'], revalidate: 3600 } });
    return Response.json({ redirect: resolve(new URL(u).searchParams.get('url')!) });
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(PAGINAS)('%s/[slug]', (base, pagina) => {
  it.each([
    ['JACKET-Reflection', 'JACKET-Reflection'],
    ['pa%C3%B1uelo-oto%C3%B1o', 'pañuelo-otoño'],
    ['pollera%20lisa', 'pollera lisa'],
    ['camisa%20', 'camisa '],
  ])('%s: se pide una vez decodificado, y la canonical es la misma dirección', async (param, slug) => {
    m.existen = [slug];
    const { alternates } = await pagina.generateMetadata(props(param));
    expect(new Set(m.pedidos)).toEqual(new Set([slug]));
    expect(alternates?.canonical).toBe(`https://www.marca.com${base}/${param}`);
  });

  it('en mayúsculas no existe y en minúsculas sí: un 308, y ahí termina', async () => {
    m.existen = ['remera-lisa'];
    const query: Record<string, string> = base === '/productos' ? { color: '3', gclid: 'x' } : {};
    expect(await destino(pagina, 'Remera-LISA', query)).toBe(`308 ${base}/remera-lisa${base === '/productos' ? '?color=3&gclid=x' : ''}`);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('no existe de ninguna forma: pregunta por la dirección bien codificada y da 404', async () => {
    expect(await destino(pagina, 'PA%C3%91UELO')).toBe('404');
    expect(resolve.mock.calls).toEqual([[`${base}/PA%C3%91UELO`]]);
  });

  // Las que se guardan enteras no ven la query: sale sin la medición.
  it('si no existe pero se mudó, va al destino (la ficha, con la medición de la visita)', async () => {
    resolve.mockReturnValue({ status: 301, location: '/producto/otra?color=1' });
    expect(await destino(pagina, 'vieja', { gclid: 'x', color: '9' })).toBe(`308 /productos/otra?color=1${base === '/productos' ? '&gclid=x' : ''}`);
  });

  it('una redirección a sí misma no da vueltas: 404', async () => {
    for (const location of [`${base}/pañuelo`, `${base}/pa%C3%B1uelo?x=1`, `${base}/pa%c3%b1uelo/`]) {
      resolve.mockReturnValue({ status: 301, location });
      expect(await destino(pagina, 'pa%C3%B1uelo')).toBe('404');
    }
  });

  it('si la API no contesta es un error, no un 404 ni una redirección', async () => {
    m.caida = true;
    expect(await destino(pagina, 'Remera')).toBe('error 0');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('con un espacio de más, va a la misma dirección sin él', async () => {
    m.existen = ['remera'];
    expect(await destino(pagina, 'remera%20')).toBe(`308 ${base}/remera`);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('una dirección que el firewall de la API no acepta, si no existe, es un 404', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>403 Forbidden</html>', { status: 403, headers: { 'content-type': 'text/html' } }));
    expect(await destino(pagina, '%3Cscript%3E')).toBe('404');
    // A una común, está frenando a la tienda entera.
    expect(await destino(pagina, 'remera')).toContain('403');
  });

  it('si no se pudo saber si se mudó, tampoco es un 404', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    expect(await destino(pagina, 'vieja')).toContain('503');
  });
});

it('una categoría con un espacio de más va a su slug real en un solo salto', async () => {
  m.existen = ['Jeans'];
  expect(await destino(paginaDeCategoria as unknown as Pagina, 'jeans%20', {}, '2')).toBe('308 /categorias/Jeans/pagina/2');
});

it('una landing despublicada con destino va ahí, sin que quede para siempre', async () => {
  m.destino = '/categorias/sale';
  expect(await destino(landing as unknown as Pagina, 'cyber')).toBe('307 /categorias/sale');
});

it('una categoría pedida con otras mayúsculas va a su slug real, en la misma página', async () => {
  m.existen = ['Jeans'];
  expect(await destino(categoria as unknown as Pagina, 'jeans')).toBe('308 /categorias/Jeans');
  expect(await destino(conFiltros as unknown as Pagina, 'jeans', { orden: 'nuevo', gclid: 'x' }, '1')).toBe('308 /categorias/Jeans?orden=nuevo&gclid=x');
  expect(await destino(conFiltros as unknown as Pagina, 'jeans', { orden: 'nuevo' }, '2')).toBe('308 /categorias/Jeans/pagina/2?orden=nuevo');
  expect(await destino(paginaDeCategoria as unknown as Pagina, 'JEANS', {}, '2')).toBe('308 /categorias/Jeans/pagina/2');
  // La API la encuentra también con comodines: cada uno sería otra copia de la misma página.
  for (const s of ['J_ans', 'Je%25s']) expect(await destino(categoria as unknown as Pagina, s)).toBe('308 /categorias/Jeans');
});
