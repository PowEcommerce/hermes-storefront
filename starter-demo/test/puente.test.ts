import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../lib/hermes', () => ({ hermes: {} }));
// Los efectos, en el momento y en orden: lo que pasa al montarse, sin un navegador.
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), useEffect: (efecto: () => void) => void efecto() }));

import { PuenteDelEditor } from '../components/blocks/PuenteDelEditor';

/** Monta el puente en una ventana de mentira. Devuelve lo que pasó, en orden. */
function montar({ enIframe, bloques = [] }: { enIframe: boolean; bloques?: string[] }) {
  const pasos: unknown[] = [];
  const ventana: Record<string, unknown> = { addEventListener: (tipo: string) => pasos.push(`escucha ${tipo}`) };
  ventana.parent = enIframe ? { postMessage: (mensaje: unknown) => pasos.push(mensaje) } : ventana;
  vi.stubGlobal('window', ventana);
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  PuenteDelEditor({ bloques });
  return pasos;
}

afterEach(() => vi.unstubAllGlobals());

describe('PuenteDelEditor', () => {
  it('al montarse avisa que está listo y qué bloques dibuja, cuando ya escucha', () => {
    const bloques = ['PageBlock::Banner', 'PageBlock::Canvas'];
    // Sólo eso: el editor usa cualquier otra opción que se le avise.
    expect(montar({ enIframe: true, bloques })).toEqual(['escucha message', { type: 'PREVIEW_READY', bloques }]);
  });

  it('avisa también en una página sin bloques (no hay ningún [data-block-id])', () => {
    expect(montar({ enIframe: true })).toContainEqual({ type: 'PREVIEW_READY', bloques: [] });
  });

  it('abierta sola, no avisa ni escucha nada', () => {
    expect(montar({ enIframe: false })).toEqual([]);
  });
});
