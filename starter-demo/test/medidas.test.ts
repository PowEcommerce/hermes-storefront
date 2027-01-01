import { createElement } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { text } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

let BlockImage: (typeof import('../components/blocks/shared'))['BlockImage'];

const COMPU = 'https://tenants.powcdn.com/tenants/marca/compu_1.jpg';
const CELULAR = 'https://tenants.powcdn.com/tenants/marca/celular_1.jpg';
const MEDIDAS: Record<string, object> = {
  'compu_1.jpg': { width: 1440, height: 420, original: { width: 2880, height: 840 } },
  'celular_1.jpg': { width: 750, height: 1000, original: { width: 750, height: 1000 } },
};

const pedir = vi.fn<(url: string, o?: object) => Promise<Response>>();
const dibujar = async (props: object = {}) =>
  text((await prerenderToNodeStream(createElement(BlockImage, { image: COMPU, mobileImage: CELULAR, alt: 'Banner', priority: true, ...props }))).prelude);
const etiqueta = (html: string, cual: string) => html.match(new RegExp(`<${cual}[^>]*>`))?.[0] ?? '';

beforeEach(async () => {
  // Lo medido queda en la memoria del módulo.
  vi.resetModules();
  ({ BlockImage } = await import('../components/blocks/shared'));
  pedir.mockReset().mockImplementation(async (url) => Response.json(MEDIDAS[url.split('/').pop()!]));
  vi.stubGlobal('fetch', pedir);
});

describe('la foto de un bloque reserva su lugar', () => {
  it('con las medidas del archivo, la de compu y la de celular por separado', async () => {
    const html = await dibujar();
    expect(etiqueta(html, 'img')).toContain('width="2880" height="840"');
    expect(etiqueta(html, 'source')).toContain('width="750" height="1000"');
    expect(pedir.mock.calls[0]).toMatchObject(['https://tenants.powcdn.com/cdn-cgi/image/format=json/tenants/marca/compu_1.jpg', { next: { revalidate: 31_536_000 } }]);
  });

  it('con una sola foto, la misma medida vale para las dos pantallas', async () => {
    const html = await dibujar({ mobileImage: COMPU });
    expect(html).not.toContain('<source');
    expect(etiqueta(html, 'img')).toContain('width="2880" height="840"');
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo medir la de celular, no reserva la de compu en el teléfono', async () => {
    pedir.mockImplementation(async (url) => (url.includes('celular') ? new Response('', { status: 404 }) : Response.json(MEDIDAS['compu_1.jpg'])));
    expect(await dibujar()).not.toMatch(/width="|height="/);
  });

  it('con el CDN caído, otra respuesta u otro sitio, la foto sale igual', async () => {
    for (const falla of [async () => Promise.reject(new Error('caído')), async () => new Response('no es json'), async () => Response.json({})]) {
      pedir.mockImplementation(falla);
      const otra = COMPU.replace('compu', `compu-${Math.random()}`);
      expect(etiqueta(await dibujar({ image: otra }), 'img')).toContain(new URL(otra).pathname);
    }
    pedir.mockClear();
    expect(await dibujar({ image: 'https://otro-sitio.com/a.jpg', mobileImage: null })).toContain('otro-sitio.com/a.jpg');
    expect(pedir).not.toHaveBeenCalled();
  });

  it('sólo le pregunta al CDN de Hermes, no a uno que se le parezca', async () => {
    for (const host of ['xpowcdn.com', 'a.powcdn.com.evil.com', 'evil.com/a.powcdn.com']) await dibujar({ image: `https://${host}/a.jpg`, mobileImage: null });
    expect(pedir).not.toHaveBeenCalled();
  });

  it('una página con muchas fotos no pasa el tope de pedidos del hosting; las que faltan, en la visita siguiente', async () => {
    // En el servidor de Next `cache` guarda por página; acá, a mano.
    let pagina = new Map<unknown, unknown>();
    vi.resetModules();
    vi.doMock('react', async (original) => ({
      ...(await original<typeof import('react')>()),
      cache: (f: (...a: unknown[]) => unknown) => (...a: unknown[]) => {
        const k = a.length ? a[0] : f;
        if (!pagina.has(k)) pagina.set(k, f(...a));
        return pagina.get(k);
      },
    }));
    const { medidasDeFoto } = await import('../lib/medidas');
    vi.doUnmock('react');
    pedir.mockImplementation(async () => Response.json(MEDIDAS['compu_1.jpg']));
    const visita = async () => {
      pagina = new Map();
      pedir.mockClear();
      const r = await Promise.all(Array.from({ length: 45 }, (_, i) => medidasDeFoto(`https://a.powcdn.com/${i}.jpg`)));
      return [pedir.mock.calls.length, r.filter(Boolean).length];
    };
    expect([await visita(), await visita(), await visita(), await visita()]).toEqual([[20, 20], [20, 40], [5, 45], [0, 45]]);
  });

  it('una foto ya medida no se vuelve a pedir en la visita siguiente', async () => {
    await dibujar();
    expect(etiqueta(await dibujar(), 'img')).toContain('width="2880" height="840"');
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it('una que falló se vuelve a probar, pero no en cada visita', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    pedir.mockRejectedValue(new Error('caído'));
    await dibujar({ mobileImage: null });
    await dibujar({ mobileImage: null });
    expect(pedir).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 61_000);
    await dibujar({ mobileImage: null });
    expect(pedir).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('si el alto ya lo pone el CSS, no pide nada', async () => {
    expect(await dibujar({ altoFijo: true })).not.toMatch(/width="|height="/);
    expect(pedir).not.toHaveBeenCalled();
  });
});
