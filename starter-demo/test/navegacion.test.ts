// La barra de carga y la protección del click vienen puestas en la tienda.
import { readFileSync } from 'node:fs';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { LinkClickGuard, NavigationProgress, onRouterTransitionStart } from '@hermesecommerce/storefront/navigation';

vi.mock('server-only', () => ({}));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', cssVars: {} }) }));
vi.mock('../lib/gopersonal', () => ({ getGoPersonal: async () => ({}) }));
vi.mock('../components/GoogleTagManager', () => ({ GoogleTagManager: () => null }));
vi.mock('../components/header/Header', () => ({ Header: () => null }));
vi.mock('../components/Footer', () => ({ Footer: () => null }));
vi.mock('../components/ScrollTop', () => ({ ScrollTop: () => null }));
vi.mock('next/font/google', () => ({ Schibsted_Grotesk: () => ({ variable: 'v' }) }));
vi.mock('../app/globals.css', () => ({}));

import RootLayout from '../app/layout';
import * as instrumentacion from '../instrumentation-client';

/** Los componentes que monta el árbol, a cualquier profundidad. */
function tipos(n: ReactNode): unknown[] {
  if (Array.isArray(n)) return n.flatMap(tipos);
  if (!isValidElement(n)) return [];
  const e = n as ReactElement<{ children?: ReactNode }>;
  return [e.type, ...tipos(e.props.children)];
}

it('el layout monta la barra y la protección del click', async () => {
  const montados = tipos(await RootLayout({ children: null }));
  expect(montados).toContain(NavigationProgress);
  expect(montados).toContain(LinkClickGuard);
});

it('Next le avisa a la barra cuando empieza una navegación', () => {
  expect(instrumentacion.onRouterTransitionStart).toBe(onRouterTransitionStart);
});

it('el CSS protege el click desde antes de hidratar y le da color a la barra', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  expect(css).toMatch(/a\[href\]:not\(\[draggable='true'\]\),\s*a\[href\] img:not\(\[draggable='true'\]\) \{\s*-webkit-user-drag: none;/);
  expect(css).toMatch(/--navigation-progress-color: var\(/);
});
