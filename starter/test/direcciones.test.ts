// Una dirección que la API no acepta (400, 403 o 414 por lo que lleva la URL) es un
// «no existe». Un 403 por el token o la tienda es una falla y se tiene que ver.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.hoisted(() => void Object.assign(process.env, { HERMES_TENANT: 'marca', HERMES_PUBLIC_TOKEN: 'pst_x', HERMES_API_URL: 'https://api.test' }));
vi.mock('@hermesecommerce/storefront/next', async () => ({
  createStorefrontClient: (await import('@hermesecommerce/storefront')).createStorefrontClient,
}));

import { esNoEncontrado } from '../lib/errors';
import { hermes } from '../lib/hermes';
import { pedirRedireccion } from '../lib/redirecciones';

const html = (status: number) => new Response(`<html>${status}</html>`, { status, headers: { 'content-type': 'text/html' } });
const json = (status: number, error: string) => Response.json({ error }, { status });
let responde: () => Response;

beforeEach(() => vi.stubGlobal('fetch', async () => responde()));
afterEach(() => vi.unstubAllGlobals());

const producto = (slug: string) => hermes.catalog.product(slug).catch((e: unknown) => (esNoEncontrado(e) ? 'no existe' : `falla ${(e as { status: number }).status}`));

describe('la API rechaza la dirección', () => {
  it.each([
    ['../../etc/passwd', 403],
    ['<script>alert(1)</script>', 403],
    ['14"', 403],
    ['\u0000', 400],
    ['.env', 403],
  ])('%j → %i: no existe', async (slug, status) => {
    responde = () => html(status);
    expect(await producto(slug)).toBe('no existe');
    expect(await hermes.content.landing(slug)).toBeNull();
    expect(await hermes.content.staticContent(slug)).toBeNull();
    expect(esNoEncontrado(await hermes.catalog.products({ category: slug }).catch((e: unknown) => e))).toBe(true);
  });

  it('demasiado larga: no existe', async () => {
    responde = () => json(414, 'Bad Request');
    expect(await producto('a'.repeat(300))).toBe('no existe');
  });
});

describe('la API rechaza a la tienda', () => {
  it('por el token o porque no la conoce: es una falla, con cualquier dirección', async () => {
    responde = () => json(403, 'Cliente desconocido');
    expect([await producto('remera'), await producto('<script>')]).toEqual(['falla 403', 'falla 403']);
    responde = () => json(401, 'Token de storefront inválido o revocado');
    expect(await producto('<script>')).toBe('falla 401');
  });

  it('el firewall la frena entera: una dirección común no pasa a «no existe»', async () => {
    responde = () => html(403);
    for (const slug of ['remera-lisa', 'pañuelo otoño', 'camisa ', 'JACKET_2.0', 'pan\u0303uelo', 'jean-(h)', 'remera-´90', "l'été", '50%-off', 'a&b;c!', 'talle*', 'n°5', 'remera..lisa'])
      expect(await producto(slug), slug).toBe('falla 403');
  });

  it('lo que va en la query no es la dirección', async () => {
    responde = () => html(403);
    await expect(hermes.catalog.bySkus(['<14">', '../x'])).rejects.toMatchObject({ status: 403 });
    await expect(pedirRedireccion('/vieja?q=<b>')).rejects.toThrow('403');
    expect(await pedirRedireccion('/vieja-%3Cb%3E')).toBeNull();
  });
});
