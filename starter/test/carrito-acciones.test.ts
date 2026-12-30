// El token del carrito (crt_) vive en una cookie httpOnly: lo que devuelve una
// Server Action lo ve el navegador, así que nunca puede ir ahí.
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const m = vi.hoisted(() => ({ poner: vi.fn(), deLink: vi.fn() }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => ({ value: 'carrito:x' }), set: m.poner, delete: vi.fn() }),
}));
vi.mock('../lib/carrito-por-link', () => ({ RECUPERO_COOKIE: 'r', leerRecupero: vi.fn(), armarCarrito: m.deLink, recuperarCarrito: m.deLink }));
vi.mock('../lib/hermes', () => ({ hermes: { cart: { addLine: async () => ({ data: { quantity_added: 1 }, cartToken: 'crt_secreto' }) } } }));

import { agregarAlCarrito, armarDesdeLink, recuperarDesdeLink } from '../app/carrito/actions';

beforeEach(() => {
  m.poner.mockReset();
  m.deLink.mockReset().mockResolvedValue({ ok: true, aviso: null, eventos: [], cartToken: 'crt_secreto' });
});

it.each([
  ['agregar', () => agregarAlCarrito(1)],
  ['el carrito de un link', () => armarDesdeLink({ items: '1:1' })],
  ['un carrito recuperado', () => recuperarDesdeLink()],
])('%s: el token va a la cookie httpOnly y no vuelve al navegador', async (_, accion) => {
  const r = await accion();
  expect(r.ok).toBe(true);
  expect(JSON.stringify(r)).not.toContain('crt_');
  expect(m.poner).toHaveBeenCalledWith('hermes_cart', 'crt_secreto', expect.objectContaining({ httpOnly: true }));
});
