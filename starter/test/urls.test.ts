import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { esHostProvisorio, esRuido, esRutaPropia, numeroDePagina, origenDe, rutaSegura, slugDe, urlDefinitiva } from '../lib/urls';

const def = (u: string) => {
  const [ruta, q] = u.split('?');
  return urlDefinitiva(ruta, q ? `?${q}` : '');
};

describe('urlDefinitiva: una sola URL por página, en un salto', () => {
  it.each([
    ['/categoria/jeans', '/categorias/jeans'],
    ['/categorias/jeans/', '/categorias/jeans'],
    ['/Categoria/jeans/?page=2&color=AZUL,ROJO', '/categorias/jeans/pagina/2?color=AZUL%2CROJO'],
    ['/categorias/jeans?page=1', '/categorias/jeans'],
    ['/categorias/jeans?page=abc', '/categorias/jeans'],
    ['/categorias/jeans/pagina/1', '/categorias/jeans'],
    ['/categorias/jeans/pagina/03', '/categorias/jeans/pagina/3'],
    ['/categorias/jeans/pagina/1?color=AZUL', '/categorias/jeans?color=AZUL'],
    ['/categorias/mujer/jeans', '/categorias/jeans'],
    ['/categorias-con-filtros/jeans/1?color=AZUL', '/categorias/jeans?color=AZUL'],
    ['/categorias-con-filtros/jeans/3', '/categorias/jeans/pagina/3'],
    // El slug queda como vino: la API distingue mayúsculas, y puede llevar acentos o espacios.
    ['/producto/Remera-Lisa?color=3', '/productos/Remera-Lisa?color=3'],
    ['/producto/pa%C3%B1uelo%20', '/productos/pa%C3%B1uelo%20'],
    ['/categoria/JEANS/', '/categorias/JEANS'],
    ['/productos/remera/azul', '/productos/remera'],
    ['/carrito/', '/carrito'],
    ['//carrito', '/carrito'],
  ])('%s → %s', (de, a) => expect(def(de)).toBe(a));

  it.each([
    '/',
    '/categorias/jeans',
    '/categorias/jeans?color=AZUL,ROJO&orden=nuevos',
    '/categorias/jeans/pagina/2',
    '/categorias/jeans/pagina/0',
    '/categorias/jeans/pagina/abc',
    '/productos/remera?color=3&utm_source=x',
    '/productos/REMERA-LISA',
    '/productos/pa%C3%B1uelo%20rojo',
    '/categorias/JEANS',
    '/buscar?q=x&page=2',
    '/no-existe/',
    '/remera/p',
  ])('%s ya es la definitiva', (u) => expect(def(u)).toBeNull());

  it('la URL definitiva no vuelve a redirigir', () => {
    for (const u of ['/Categoria/A/B/?page=7&x=1', '/PRODUCTO/X/', '/categorias/ñandú', '/categorias/pagina/2', '/categorias/x/pagina']) {
      const a = def(u);
      if (a) expect(def(a)).toBeNull();
    }
  });
});

describe('rutas de la tienda', () => {
  it('toda página y ruta de app/ está en esRutaPropia (si no, se consultarían redirecciones en cada visita)', () => {
    const app = join(__dirname, '../app');
    const rutas = readdirSync(app, { recursive: true, encoding: 'utf8' })
      .filter((f) => /(^|[\\/])(page|route)\.tsx?$/.test(f))
      .map((f) => `/${relative(app, join(app, f)).split(sep).slice(0, -1).join('/')}`.replace(/\[\w+\]/g, 'x'));
    expect(rutas.length).toBeGreaterThan(10);
    expect(rutas.filter((r) => !esRutaPropia(r))).toEqual([]);
  });
  it('las viejas no son propias, y el ruido no se consulta', () => {
    for (const r of ['/remera/p', '/jeans', '/invierno/abrigos', '/busca', '/categorias', '/productos/a/b']) expect(esRutaPropia(r)).toBe(false);
    for (const r of ['/wp-login.php', '/.env', '/arquivos/ids/1/foto.jpg', '/_next/x']) expect(esRuido(r)).toBe(true);
    for (const r of ['/remera/p', '/ayuda.html', '/jeans']) expect(esRuido(r)).toBe(false);
  });
});

it('slugDe: decodifica una sola vez, y nunca tira', () => {
  expect(['pa%C3%B1uelo', 'pollera%20lisa', 'JEANS', '100%25', '50%'].map(slugDe)).toEqual(['pañuelo', 'pollera lisa', 'JEANS', '100%', '50%']);
});

it('numeroDePagina', () => {
  expect(['1', '02', '9999'].map(numeroDePagina)).toEqual([1, 2, 9999]);
  expect(['0', '-1', '1.5', '10000', '', 'x', undefined].map(numeroDePagina)).toEqual(Array(7).fill(null));
});

it('el dominio canónico nunca es una dirección provisoria', () => {
  expect(origenDe('www.marca.com.ar')).toBe('https://www.marca.com.ar');
  expect(origenDe('http://www.marca.com.ar/')).toBe('https://www.marca.com.ar');
  for (const h of ['marca.hermescdn.app', 'https://x--marca.hermescdn.app', 'x.workers.dev', 'localhost:3000', '127.0.0.1:3000', '', null, ':::'])
    expect(origenDe(h)).toBeNull();
  expect(esHostProvisorio('nohermescdn.app')).toBe(false);
});

it('rutaSegura: sólo rutas de la tienda', () => {
  expect(rutaSegura('/productos/x?a=1')).toBe('/productos/x?a=1');
  for (const x of ['//evil.com', '/\\evil.com', 'https://evil.com', 'x', null, 3]) expect(rutaSegura(x)).toBeNull();
});
