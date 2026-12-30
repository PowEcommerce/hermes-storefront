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

  it('en el borrador de una categoría, los bloques se nombran por su lugar en la lista', () => {
    const mensajes: unknown[] = [];
    let alMensaje: (e: unknown) => void = () => {};
    const oyentes: Record<string, () => void> = {};
    const caja = { dataset: { blockIndex: '2' }, style: {} as Record<string, string>, addEventListener: (t: string, f: () => void) => (oyentes[t] = f) };
    vi.stubGlobal('CSS', { escape: String });
    vi.stubGlobal('window', { parent: { postMessage: (x: unknown) => mensajes.push(x) }, addEventListener: (_: string, f: typeof alMensaje) => (alMensaje = f) });
    vi.stubGlobal('document', { querySelectorAll: (q: string) => (q === '[data-block-index]' ? [caja] : []), querySelector: (q: string) => (q === '[data-block-index="2"]' ? caja : null) });
    PuenteDelEditor({ bloques: [], porIndice: true });
    oyentes.click();
    expect(mensajes).toContainEqual({ type: 'BLOCK_CLICK', blockIndex: 2 });
    alMensaje({ origin: 'https://hermes.pow.la', data: { type: 'HIGHLIGHT_BLOCK', blockIndex: 2 } });
    expect(caja.style.outline).toContain('solid');
    // Sólo le hace caso al admin.
    for (const origin of ['https://evil.com', 'https://hermes.pow.la.evil.com', 'http://hermes.pow.la', 'null', '']) {
      alMensaje({ origin, data: { type: 'CLEAR_HIGHLIGHT' } });
      expect(caja.style.outline, origin).toContain('solid');
    }
    alMensaje({ origin: 'https://admin.pow.la', data: { type: 'CLEAR_HIGHLIGHT' } });
    expect(caja.style.outline).toBe('');
  });

  it('abierta sola, no avisa ni escucha nada', () => {
    expect(montar({ enIframe: false })).toEqual([]);
  });
});
