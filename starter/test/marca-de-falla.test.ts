import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

let alInsertar: () => React.ReactNode = () => null;
vi.mock('next/navigation', () => ({ useServerInsertedHTML: (f: () => React.ReactNode) => (alInsertar = f) }));
import { MarcaDeFalla } from '../components/MarcaDeFalla';

const g = globalThis as { __openNextAls?: unknown };
afterEach(() => delete g.__openNextAls);

it('deja la marca UNA vez, aunque la API falle cuando la página ya empezó a salir', () => {
  const pedido: { hermesFalla?: boolean } = {};
  g.__openNextAls = { getStore: () => pedido };
  expect(renderToStaticMarkup(createElement(MarcaDeFalla))).toBe('');
  expect(alInsertar()).toBeNull();
  pedido.hermesFalla = true;
  // El hosting busca exactamente este texto.
  expect(renderToStaticMarkup(alInsertar() as React.ReactElement)).toContain('name="hermes-falla"');
  expect(alInsertar()).toBeNull();
});

it('fuera del hosting no hace nada, y está en el layout', () => {
  renderToStaticMarkup(createElement(MarcaDeFalla));
  expect(alInsertar()).toBeNull();
  expect(readFileSync(join(__dirname, '..', 'app', 'layout.tsx'), 'utf8')).toContain('<MarcaDeFalla />');
});
