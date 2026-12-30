// Una sola llamada de contenido a Go Personal por vista: cada una borra lo que
// mostró la anterior. Los hooks son de mentira (acá no hay DOM): un efecto corre
// al montar y cuando cambian sus dependencias.
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  url: new URL('https://tienda.ejemplo.test/'),
  celdas: [] as unknown[],
  i: 0,
}));
const paginas = vi.hoisted(() => [] as unknown[]);

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useRef: (inicial: unknown) => (h.celdas[h.i++] ??= { current: inicial }),
  useEffect: (fn: () => void, deps: unknown[]) => {
    const n = h.i++;
    const antes = h.celdas[n] as unknown[] | undefined;
    h.celdas[n] = deps;
    if (!antes || deps.some((d, k) => d !== antes[k])) fn();
  },
}));
vi.mock('next/navigation', () => ({
  usePathname: () => h.url.pathname,
  useSearchParams: () => h.url.searchParams,
}));
vi.mock('@hermesecommerce/storefront/gopersonal', async (original) => ({
  ...(await original<typeof import('@hermesecommerce/storefront/gopersonal')>()),
  goPersonalPage: (ctx: unknown) => ctx && paginas.push(ctx),
  trackGoPersonalCart: (lineas: unknown[], o: { page?: boolean } = {}) =>
    paginas.push([o.page === false ? 'estado' : 'cart', lineas.length]),
}));

import { GoPersonalCarrito, GoPersonalPagina } from '../components/GoPersonal';

const render = (fn: () => unknown) => {
  h.i = 0;
  fn();
};

beforeEach(() => {
  h.celdas = [];
  paginas.length = 0;
});

it('una llamada por página, también al buscar otra cosa desde los resultados', () => {
  for (const ruta of [
    '/',
    '/categorias/jeans',
    '/categorias/jeans?orden=precio',
    '/productos/remera', // la ficha manda la suya
    '/buscar?q=remera',
    '/buscar?q=remera&page=2',
    '/buscar?q=jean',
    '/carrito', // ídem
    '/checkout',
  ]) {
    h.url = new URL(ruta, h.url);
    render(() => GoPersonalPagina());
  }
  expect(paginas).toEqual([
    { pageType: 'home' },
    { pageType: 'category', category: 'jeans' },
    { pageType: 'search' },
    { pageType: 'search' },
    { pageType: 'checkout' },
  ]);
});

it('el carrito pide su contenido una vez; después sólo actualiza el estado', () => {
  const linea = { productId: 1, quantity: 1, price: 10 };
  render(() => GoPersonalCarrito({ lineas: [linea] }));
  render(() => GoPersonalCarrito({ lineas: [linea] }));
  render(() => GoPersonalCarrito({ lineas: [linea, { ...linea, productId: 2 }] }));
  expect(paginas).toEqual([['cart', 1], ['estado', 2]]);
});
