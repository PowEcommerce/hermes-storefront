import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const config = vi.hoisted(() => ({ get: vi.fn() }));
const checkoutSessions = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/hermes', () => ({ hermes: { config, checkoutSessions }, tienePrivado: true }));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', cssVars: {} }) }));
vi.mock('../lib/gopersonal', () => ({ getGoPersonal: async () => ({}) }));
vi.mock('../components/header/Header', () => ({ Header: () => null }));
vi.mock('../components/Footer', () => ({ Footer: () => null }));
vi.mock('../components/ScrollTop', () => ({ ScrollTop: () => null }));
vi.mock('next/font/google', () => ({ Schibsted_Grotesk: () => ({ variable: 'v' }) }));
vi.mock('../app/globals.css', () => ({}));
vi.mock('../app/checkout/vuelta/VaciarCarrito', () => ({ VaciarCarrito: () => null }));

import RootLayout from '../app/layout';
import VueltaDelCheckout from '../app/checkout/vuelta/page';
import { MedirCompra } from '../app/checkout/vuelta/MedirCompra';
import { GoogleTagManager } from '../components/GoogleTagManager';

const html = async () => renderToStaticMarkup(await GoogleTagManager());

describe('GoogleTagManager', () => {
  afterEach(() => void vi.unstubAllEnvs());

  it('sin contenedor, o sin poder leer la config: nada en el HTML', async () => {
    config.get.mockResolvedValueOnce({ checkout: null });
    expect(await html()).toBe('');
    config.get.mockRejectedValueOnce(new Error('API caída'));
    expect(await html()).toBe('');
  });

  it('en el hosting de Hermes lo pide por la tienda, con Google de respaldo', async () => {
    vi.stubEnv('HERMES_ENVIRONMENT', 'production');
    config.get.mockResolvedValue({ checkout: { config: { gtm: 'GTM-ABC1234' } } });
    const h = await html();
    expect(h).toMatch(/^<script id="gtm">/);
    expect(h).toContain('/gtg/?id=');
    expect(h).toContain('https://www.googletagmanager.com/gtm.js?id=');
    expect(h).toContain('/home/preview');
  });

  it('hosteada en otro lado: directo de Google', async () => {
    vi.stubEnv('HERMES_ENVIRONMENT', undefined);
    config.get.mockResolvedValue({ checkout: { config: { gtm: 'GTM-ABC1234' } } });
    const h = await html();
    expect(h).toContain('https://www.googletagmanager.com/gtm.js?id=');
    expect(h).not.toContain('/gtg/');
  });
});

type Nodo = { type?: unknown; props?: { children?: unknown; [k: string]: unknown } };
/** Los elementos de un árbol de React sin dibujar, en orden. */
const elementos = (n: unknown): Nodo[] =>
  Array.isArray(n) ? n.flatMap(elementos) : n && typeof n === 'object' ? [n as Nodo, ...elementos((n as Nodo).props?.children)] : [];

it('el layout lo monta una vez, primero en el <body> (escucha desde el primer gesto)', async () => {
  const todos = elementos(await RootLayout({ children: null }));
  expect(todos.filter((e) => e.type === GoogleTagManager)).toHaveLength(1);
  expect(todos[todos.findIndex((e) => e.type === 'body') + 1].type).toBe(GoogleTagManager);
});

describe('la compra en /checkout/vuelta', () => {
  const PAGA = { status: 'completed', payment_status: 'paid', order_id: 987, amount: 45999.9, currency: 'ARS' };
  const conGtm = (gtm: string | null) => config.get.mockResolvedValue({ checkout: { config: { gtm } } });
  beforeEach(() => void conGtm('GTM-ABC1234'));
  const medir = async (sesion: object, query: Record<string, string> = {}) => {
    checkoutSessions.get.mockResolvedValueOnce(sesion);
    const searchParams = Promise.resolve({ checkout_session_id: 'cs_abc', ...query });
    const pagina = await VueltaDelCheckout({ searchParams, params: Promise.resolve({}) });
    return elementos(pagina).find((e) => e.type === MedirCompra)?.props;
  };

  it('pagada: el purchase sale de la sesión, nunca de la query', async () => {
    expect((await medir(PAGA, { order_id: '1', amount: '9', payment_status: 'paid' }))?.purchase).toEqual({
      event: 'purchase',
      ecommerce: { transaction_id: '987', value: 45999.9, currency: 'ARS' },
    });
  });

  it('sin contenedor no hay purchase', async () => {
    conGtm(null);
    expect((await medir(PAGA))?.purchase).toBeNull();
  });

  it('pendiente, rechazada o sin terminar: no hay purchase, diga lo que diga la query', async () => {
    for (const cambio of [
      { payment_status: 'pending' },
      { payment_status: 'failed' },
      { payment_status: 'canceled' },
      { status: 'open', payment_status: null },
    ])
      expect((await medir({ ...PAGA, ...cambio }, { payment_status: 'paid' }))?.purchase ?? null, JSON.stringify(cambio)).toBeNull();
  });
});
