import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_API_URL } from '@hermesecommerce/storefront';

const api = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
let bajas: () => Response = () => Response.json({ paths: [] });
/** Lo que contesta `resolve`; `gone` contesta `bajas()`. */
const responder = (f: () => Response | Promise<Response>) =>
  api.mockImplementation(async (url) => (url.endsWith('/redirects/gone') ? bajas() : f()));
const responde = (redirect: unknown) => responder(() => Response.json({ redirect }));
const consultas = () => api.mock.calls.filter(([u]) => u.includes('/redirects/resolve'));
let middleware: (typeof import('../middleware'))['middleware'];
const pedir = (url: string, method = 'GET', headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`https://www.marca.com${url}`, { method, headers }));

beforeEach(async () => {
  // La lista de bajas queda en memoria del módulo.
  vi.resetModules();
  ({ middleware } = await import('../middleware'));
  bajas = () => Response.json({ paths: [] });
  responde(null);
  vi.stubGlobal('fetch', api);
  vi.stubEnv('HERMES_PUBLIC_TOKEN', 'pst_x');
  vi.stubEnv('HERMES_TENANT', 'marca');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  api.mockReset();
});

describe('middleware', () => {
  it('una categoría con filtros u orden la dibuja otra página; sin nada que la cambie, la guardada', async () => {
    const dibuja = async (u: string) => (await pedir(u)).headers.get('x-middleware-rewrite')?.replace('https://www.marca.com', '') ?? null;
    expect(await dibuja('/categorias/jeans?color=AZUL&talle=M&gclid=x')).toBe('/categorias-con-filtros/jeans/1?color=AZUL&talle=M&gclid=x');
    expect(await dibuja('/categorias/pa%C3%B1uelos/pagina/2?orden=nuevos')).toBe('/categorias-con-filtros/pa%C3%B1uelos/2?orden=nuevos');
    for (const u of ['/categorias/jeans', '/categorias/jeans/pagina/2', '/categorias/jeans?utm_source=mail&fbclid=1&_rsc=ab', '/productos/x?color=1', '/buscar?q=x'])
      expect(await dibuja(u), u).toBeNull();
    const { headers } = await pedir('/categorias/jeans?color=AZUL', 'GET', { host: 'tienda.com:8443' });
    expect(headers.get('x-middleware-rewrite')).toBe('https://tienda.com:8443/categorias-con-filtros/jeans/1?color=AZUL');
    // La interna no es una dirección: va a la de siempre.
    const r = await pedir('/categorias-con-filtros/jeans/1?color=AZUL');
    expect([r.status, r.headers.get('location')]).toEqual([308, 'https://www.marca.com/categorias/jeans?color=AZUL']);
  });
  it('una categoría que se va a otra dirección conserva la medición: la arma la que lee la query', async () => {
    const dibuja = async (u: string) => (await pedir(u)).headers.get('x-middleware-rewrite')?.replace('https://www.marca.com', '') ?? null;
    // Con otras mayúsculas, sin preguntar nada.
    expect(await dibuja('/categorias/JEANS?utm_source=mail&gclid=1')).toBe('/categorias-con-filtros/JEANS/1?utm_source=mail&gclid=1');
    expect(consultas()).toHaveLength(0);
    // Sin medición no hay nada que perder: la guardada, que redirige igual.
    expect(await dibuja('/categorias/JEANS')).toBeNull();
    // Mudada: la página comprueba antes que la categoría no exista.
    responde({ status: 301, location: '/categorias/nueva' });
    const r = await pedir('/categorias/vieja/pagina/2?gclid=1');
    expect([r.status, r.headers.get('location')]).toEqual([200, null]);
    expect(r.headers.get('x-middleware-rewrite')).toBe('https://www.marca.com/categorias-con-filtros/vieja/2?gclid=1');
    expect(new URL(consultas()[0][0]).searchParams.get('url')).toBe('/categorias/vieja');
    // Sin medición ni se pregunta; si no se mudó, la guardada.
    expect(await dibuja('/categorias/vieja')).toBeNull();
    expect(consultas()).toHaveLength(1);
    responde(null);
    expect(await dibuja('/categorias/jeans?utm_source=x')).toBeNull();
  });

  it('si no se puede saber si se mudó, se muestra igual y no se insiste en cada visita', async () => {
    const guardado = new Map<string, Response>();
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async (k: Request) => guardado.get(k.url)?.clone(),
        put: async (k: Request, v: Response) => void guardado.set(k.url, v),
      }),
    });
    responder(() => Promise.reject(new Error('timeout')));
    for (let i = 0; i < 3; i++) expect((await pedir(`/categorias/jeans?gclid=${i}`)).headers.get('x-middleware-next')).toBe('1');
    expect(consultas()).toHaveLength(1);
  });

  it('la misma categoría escrita con otra codificación no deja otra copia guardada', async () => {
    for (const u of ['/categorias/%6Aeans', '/categorias/je%61ns/pagina/2']) expect((await pedir(u)).headers.get('x-middleware-rewrite'), u).toContain('/categorias-con-filtros/');
    for (const u of ['/categorias/pa%C3%B1uelos', '/categorias/pa%c3%b1uelos', '/categorias/tops-%26-bodies'])
      expect((await pedir(u)).headers.get('x-middleware-rewrite'), u).toBeNull();
  });

  it('no corre en lo que atiende el hosting: /checkout, /gtg y la API', async () => {
    const { config } = await import('../middleware');
    const corre = (ruta: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(ruta));
    for (const u of ['/gtg', '/gtg/', '/gtg/g/collect', '/checkout', '/checkout/vuelta', '/api/x', '/rails-api/v2/cart', '/_next/static/a.js'])
      expect(corre(u), u).toBe(false);
    for (const u of ['/', '/gtg-algo', '/gtgx', '/checkouts', '/productos/x', '/remera/p']) expect(corre(u), u).toBe(true);
  });

  it('normaliza con un 308, sin consultar la API', async () => {
    const r = await pedir('/categoria/jeans/?page=2');
    expect([r.status, r.headers.get('location')]).toEqual([308, 'https://www.marca.com/categorias/jeans/pagina/2']);
    expect(r.headers.get('cache-control')).toBe('public, max-age=3600');
    expect((await pedir('/categoria/x?page=2&gclid=1')).headers.get('location')).toBe('https://www.marca.com/categorias/x/pagina/2?gclid=1');
    expect(consultas()).toHaveLength(0);
  });

  it('las páginas de la tienda, los archivos y los POST pasan sin consultar', async () => {
    for (const u of ['/', '/categoria/preview?category_preview_token=x', '/categorias/jeans', '/productos/x?color=1', '/carrito', '/sitemap.xml', '/foto.jpg', '/wp-admin'])
      expect((await pedir(u)).headers.get('x-middleware-next')).toBe('1');
    await pedir('/remera/p', 'POST');
    expect(consultas()).toHaveLength(0);
  });

  it('una URL vieja: 301 directo al destino, consultando sin la medición ni el skuId', async () => {
    responde({ status: 301, location: '/productos/remera' });
    const r = await pedir('/Remera/p?skuId=1&utm_source=x');
    expect([r.status, r.headers.get('location')]).toEqual([301, 'https://www.marca.com/productos/remera?utm_source=x']);
    expect(r.headers.get('cache-control')).toBe('public, max-age=3600');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe(`${DEFAULT_API_URL}/api/v2/redirects/resolve?url=%2Fremera%2Fp`);
    expect(new Headers(init?.headers).get('x-storefront-token')).toBe('pst_x');
    // Sin User-Agent el firewall de la API contesta 403 y la URL vieja da 503.
    expect(new Headers(init?.headers).get('user-agent')).toBeTruthy();
  });

  it('HERMES_API_URL terminada en /api (así la carga el hosting) no la duplica', async () => {
    vi.stubEnv('HERMES_API_URL', 'https://api.test/api/');
    await pedir('/remera/p');
    expect(consultas()[0][0]).toBe('https://api.test/api/v2/redirects/resolve?url=%2Fremera%2Fp');
  });

  it('el destino recibe la medición de la visita, sin pisar la suya ni pasar lo demás', async () => {
    responde({ status: 301, location: '/categorias/x?talle=M&utm_source=mail' });
    const r = await pedir('/vieja?gclid=a&gad_source=1&gad_campaignid=2&fbclid=b&utm_source=z&utm_campaign=c%20d&srsltid=e&skuId=9&map=c&order=1');
    expect(r.headers.get('location')).toBe(
      'https://www.marca.com/categorias/x?talle=M&utm_source=mail&gclid=a&gad_source=1&gad_campaignid=2&fbclid=b&utm_campaign=c+d&srsltid=e',
    );
  });

  it('dada de baja: 410; 404 sólo si Hermes dice que no hay redirección', async () => {
    responde({ status: 410, location: null });
    expect((await pedir('/busca?ft=x')).status).toBe(410);
    responde(null);
    expect((await pedir('/nada')).headers.get('x-middleware-next')).toBe('1');
  });

  it.each([
    ['503', () => new Response('', { status: 503 })],
    ['429', () => new Response('', { status: 429 })],
    ['404 del endpoint', () => new Response('{}', { status: 404 })],
    ['otra respuesta', () => Response.json({})],
    ['timeout', () => Promise.reject(new Error('timeout'))],
  ])('si Hermes falla (%s): 503 con Retry-After y sin caché, nunca un 404', async (_n, f) => {
    responder(f);
    const r = await pedir('/remera/p');
    expect([r.status, r.headers.get('retry-after'), r.headers.get('cache-control')]).toEqual([503, '120', 'no-store']);
    expect(r.headers.get('x-middleware-next')).toBeNull();
  });

  it('una ficha o categoría dada de baja: 410, con la lista pedida UNA vez', async () => {
    bajas = () => Response.json({ paths: ['/productos/chau', '/categorias/pañuelos'] });
    for (const u of ['/productos/chau?color=2', '/categorias/pa%C3%B1uelos', '/categorias/pa%C3%B1uelos/pagina/2']) expect((await pedir(u)).status).toBe(410);
    for (const u of ['/productos/otra', '/', '/carrito']) expect((await pedir(u)).headers.get('x-middleware-next')).toBe('1');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('si la lista de bajas falla, las páginas andan igual y no se insiste en cada visita', async () => {
    bajas = () => new Response('', { status: 500 });
    for (let i = 0; i < 3; i++) expect((await pedir('/productos/x')).headers.get('x-middleware-next')).toBe('1');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('si la lista falla después de una buena, sigue valiendo la última', async () => {
    vi.useFakeTimers({ now: 0 });
    try {
      bajas = () => Response.json({ paths: ['/productos/chau'] });
      expect((await pedir('/productos/chau')).status).toBe(410);
      bajas = () => new Response('', { status: 500 });
      for (let i = 1; i <= 3; i++) {
        vi.setSystemTime(i * 301_000);
        expect((await pedir('/productos/chau')).status).toBe(410);
        expect((await pedir('/productos/otra')).headers.get('x-middleware-next')).toBe('1');
      }
      expect(api).toHaveBeenCalledTimes(4); // La buena y un reintento por vez.
      // Cuando vuelve, vale la nueva.
      bajas = () => Response.json({ paths: [] });
      vi.setSystemTime(4 * 301_000);
      expect((await pedir('/productos/chau')).headers.get('x-middleware-next')).toBe('1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('una dirección que el firewall de la API no acepta es un 404; un bloqueo a la tienda, no', async () => {
    const html = { 'content-type': 'text/html' };
    responder(() => new Response('<html>403</html>', { status: 403, headers: html }));
    for (const u of ['/..%2f..%2fetc/passwd', '/.env', '/buscar-%3Cscript%3E']) expect((await pedir(u)).headers.get('x-middleware-next'), u).toBe('1');
    for (const u of ['/remera/p', '/vieja.html?map=c,b', '/jean-(h)/p', '/remera-%C2%B490', '/vieja?q=%3Cb%3E']) expect((await pedir(u)).status, u).toBe(503);
  });

  it('manda la IP del visitante sólo con el token privado', async () => {
    const ip = { 'cf-connecting-ip': '200.1.2.3', 'x-visitor-ip': '6.6.6.6' };
    await pedir('/a', 'GET', ip);
    vi.stubEnv('HERMES_PRIVATE_TOKEN', 'psk_x');
    await pedir('/b', 'GET', ip);
    const [sin, con] = consultas().map(([, init]) => new Headers(init?.headers));
    expect([sin.get('x-visitor-ip'), sin.get('x-storefront-token')]).toEqual([null, 'pst_x']);
    expect([con.get('x-visitor-ip'), con.get('x-storefront-private-token'), con.get('x-storefront-token')]).toEqual(['200.1.2.3', 'psk_x', null]);
  });

  it('una dirección mal codificada: 400, no un error de la tienda', async () => {
    for (const u of ['/productos/%E0%A4%A', '/categoria/50%/']) expect((await pedir(u)).status).toBe(400);
    expect((await pedir('/productos/50%25')).headers.get('x-middleware-next')).toBe('1');
  });

  it('nunca redirige a otro sitio', async () => {
    for (const location of ['https://evil.com', '//evil.com', '/\\evil.com']) {
      responde({ status: 301, location });
      expect((await pedir('/vieja')).headers.get('location')).toBeNull();
    }
  });

  it('si la Cache API falla, se consulta igual', async () => {
    vi.stubGlobal('caches', { open: async () => ({ match: () => Promise.reject(new Error('x')), put: () => Promise.reject(new Error('x')) }) });
    responde({ status: 301, location: '/productos/remera' });
    expect((await pedir('/remera/p')).status).toBe(301);
  });

  it('con la Cache API, la segunda visita no consulta (y un «no existe» también se guarda)', async () => {
    const guardado = new Map<string, Response>();
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async (k: Request) => guardado.get(k.url)?.clone(),
        put: async (k: Request, v: Response) => void guardado.set(k.url, v),
      }),
    });
    responde({ status: 301, location: '/productos/remera' });
    await pedir('/remera/p?skuId=1');
    expect((await pedir('/remera/p?skuId=2')).status).toBe(301);
    responde(null);
    await pedir('/nada');
    await pedir('/nada');
    expect(consultas()).toHaveLength(2);
  });
});
