// Las direcciones de la ficha y las categorías salen de ROUTES en todos lados.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { goPersonalContextFor } from '@hermesecommerce/storefront/gopersonal';
import { ROUTES } from '../lib/links';

const raiz = join(__dirname, '..');
const codigo = ['app', 'components', 'lib'].flatMap((c) =>
  readdirSync(join(raiz, c), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => [`${c}/${f}`, readFileSync(join(raiz, c, f), 'utf8')] as const),
);

it('ningún link lleva la ruta vieja ni la escribe a mano', () => {
  const a_mano = codigo.filter(([, t]) => /(href=|href: ?|push\()\{?[`'"]\/(categorias?|productos?)\//.test(t)).map(([f]) => f);
  expect(a_mano).toEqual([]);
});

it('Go Personal reconoce la ficha y las categorías de esta tienda', () => {
  const rutas = { product: ROUTES.product(''), category: ROUTES.category('') };
  expect(goPersonalContextFor('/categorias/jeans/pagina/2', rutas)).toEqual({ pageType: 'category', category: 'jeans' });
  // La ficha manda su propio contexto, con el producto.
  expect(goPersonalContextFor('/productos/remera', rutas)).toBeNull();
  const [, componente] = codigo.find(([f]) => f === 'components/GoPersonal.tsx')!;
  expect(componente).toContain('goPersonalContextFor(pathname, RUTAS)');
});

it.each([
  ['app/pages/[slug]/page.tsx', 60],
  ['app/categorias/[slug]/page.tsx', 300],
  ['app/categorias/[slug]/pagina/[n]/page.tsx', 300],
  ['app/info/[path]/page.tsx', 300],
])('%s sale de la caché: no lee el pedido', (archivo, segundos) => {
  const [, pagina] = codigo.find(([f]) => f === archivo)!;
  const sinComentarios = pagina.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  expect(sinComentarios).toContain('generateStaticParams = () => []');
  expect(sinComentarios).toContain(`revalidate = ${segundos}`);
  expect(sinComentarios).not.toMatch(/await searchParams|, searchParams|headers\(|cookies\(|force-dynamic/);
});
