// La barra de carga y la protección del click vienen puestas en la tienda.
import { readFileSync } from 'node:fs';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { LinkClickGuard, NavigationProgress, onRouterTransitionStart } from '@hermesecommerce/storefront/navigation';

vi.mock('server-only', () => ({}));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', cssVars: {} }) }));
vi.mock('../lib/gopersonal', () => ({ getGoPersonal: async () => ({}) }));
const config = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { config } }));
vi.mock('../components/GoogleTagManager', () => ({ GoogleTagManager: () => null }));
vi.mock('../components/header/Header', () => ({ Header: () => null }));
vi.mock('../components/Footer', () => ({ Footer: () => null }));
vi.mock('../components/ScrollTop', () => ({ ScrollTop: () => null }));
vi.mock('next/font/google', () => ({ Schibsted_Grotesk: () => ({ variable: 'v' }) }));
vi.mock('../app/globals.css', () => ({}));

import RootLayout from '../app/layout';
import * as instrumentacion from '../instrumentation-client';

type Elemento = ReactElement<{ children?: ReactNode } & Record<string, unknown>>;

/** Los elementos que monta el árbol, a cualquier profundidad. */
function elementos(n: ReactNode): Elemento[] {
  if (Array.isArray(n)) return n.flatMap(elementos);
  if (!isValidElement(n)) return [];
  const e = n as Elemento;
  return [e, ...elementos(e.props.children)];
}
const montar = async () => elementos(await RootLayout({ children: null }));

it('el layout monta la barra y la protección del click', async () => {
  config.get.mockResolvedValue({});
  const montados = (await montar()).map((e) => e.type);
  expect(montados).toContain(NavigationProgress);
  expect(montados).toContain(LinkClickGuard);
});

it('la barra toma lo que la marca eligió en Hermes; sin config, la de siempre', async () => {
  const barra = async () => (await montar()).find((e) => e.type === NavigationProgress)!.props;
  config.get.mockResolvedValue({ navigation_progress: { enabled: false, color: '#e4002b' } });
  expect(await barra()).toEqual({ enabled: false, color: '#e4002b' });
  config.get.mockRejectedValue(new Error('API caída'));
  expect(await barra()).toEqual({ enabled: true, color: null });
});

it('Next le avisa a la barra cuando empieza una navegación', () => {
  expect(instrumentacion.onRouterTransitionStart).toBe(onRouterTransitionStart);
});

it('el CSS protege el click desde antes de hidratar y le da color a la barra', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  expect(css).toMatch(/a\[href\]:not\(\[draggable='true'\]\),\s*a\[href\] img:not\(\[draggable='true'\]\) \{\s*-webkit-user-drag: none;/);
  expect(css).toMatch(/--navigation-progress-color: var\(/);
});
