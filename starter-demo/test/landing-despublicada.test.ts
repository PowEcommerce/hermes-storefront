import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const pedir = vi.hoisted(() => vi.fn());
vi.mock('../lib/hermes', () => ({ hermes: { content: { landing: pedir } } }));

import { destinoDeLanding, getLanding } from '../lib/content';

beforeEach(() => pedir.mockReset());
const destino = async (cuerpo: unknown, slug = 'cyber') => {
  pedir.mockResolvedValue(cuerpo);
  return destinoDeLanding(await getLanding(slug), slug);
};

it('despublicada con destino: va ahí', async () => {
  expect(await destino({ redirect: { to: '/categorias/sale?orden=nuevo', permanent: false } })).toBe('/categorias/sale?orden=nuevo');
});

it('un destino que no sirve, o que es ella misma, no redirige', async () => {
  for (const to of ['', null, 'javascript:alert(1)', '/pages/cyber', '/pages/cyber?x=1']) expect(await destino({ redirect: { to } })).toBeNull();
  for (const to of ['/pages/otoño', '/pages/oto%C3%B1o']) expect(await destino({ redirect: { to } }, 'otoño')).toBeNull();
});

it('publicada o inexistente: sin destino', async () => {
  expect(await destino({ title: 'Cyber', slug: 'cyber', page_blocks: [], sections: [] })).toBeNull();
  expect(await destino(null)).toBeNull();
});
