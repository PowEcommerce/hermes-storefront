import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../lib/seo', () => ({ origenDelSitemap: () => 'https://www.marca.com' }));
const m = vi.hoisted(() => ({ datos: vi.fn(), categorias: vi.fn(), landings: vi.fn() }));
vi.mock('../lib/hermes', () => ({
  hermes: { api: { GET: m.datos }, catalog: { categories: m.categorias }, content: { landings: m.landings } },
}));

import { GET as indice } from '../app/sitemap.xml/route';
import { GET as categorias } from '../app/sitemap_categorias.xml/route';
import { GET as informacion } from '../app/sitemap_informacion.xml/route';
import { GET as productos } from '../app/sitemap_productos.xml/route';

const req = new Request('https://www.marca.com/sitemap.xml');
const enlaces = async (r: Response) => [...(await r.text()).matchAll(/<loc>https:\/\/www\.marca\.com([^<]*)<\/loc>/g)].map((x) => x[1]);

beforeEach(() => {
  m.datos.mockReset().mockResolvedValue({
    data: {
      products: [{ slug: 'JACKET-Azul', updated_at: null, image: null }, { slug: 'pañuelo ', updated_at: null, image: null }],
      categories: [{ slug: 'jeans', products_count: 2, updated_at: null }],
      statics: [{ slug: 'Envios', updated_at: null }],
    },
  });
  m.categorias.mockReset().mockResolvedValue({ categories: [{ name: 'Jeans', slug: 'jeans' }] });
  m.landings.mockReset().mockResolvedValue({ landings: [{ slug: 'otoño' }] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('con datos: los tres, y las direcciones con el slug real', async () => {
  expect(await enlaces(await indice(req))).toEqual(['/sitemap_categorias.xml', '/sitemap_productos.xml', '/sitemap_informacion.xml']);
  expect(m.datos).toHaveBeenCalledTimes(1);
  expect(await enlaces(await productos(req))).toEqual(['/productos/JACKET-Azul', '/productos/pa%C3%B1uelo%20']);
  expect(await enlaces(await categorias(req))).toEqual(['/categorias/jeans']);
  expect(await enlaces(await informacion(req))).toEqual(['/', '/info/Envios', '/pages/oto%C3%B1o']);
});

it('una tienda nueva, sin productos ni categorías: ni `<urlset>` vacío ni enlace en el índice', async () => {
  m.datos.mockResolvedValue({ data: { products: [], categories: [], statics: [] } });
  m.categorias.mockResolvedValue({ categories: [] });
  m.landings.mockResolvedValue({ landings: [] });
  expect(await enlaces(await indice(req))).toEqual(['/sitemap_informacion.xml']);
  for (const ruta of [productos, categorias]) {
    const r = await ruta(req);
    expect([r.status, r.headers.get('cache-control')]).toEqual([404, 'no-store']);
    expect(await r.text()).not.toContain('<urlset');
  }
  expect((await informacion(req)).status).toBe(200);
});

it('con la API caída: el índice los enlaza igual y cada uno contesta 503', async () => {
  m.datos.mockRejectedValue(new Error('caída'));
  expect(await enlaces(await indice(req))).toHaveLength(3);
  for (const ruta of [productos, categorias, informacion]) expect((await ruta(req)).status).toBe(503);
});
