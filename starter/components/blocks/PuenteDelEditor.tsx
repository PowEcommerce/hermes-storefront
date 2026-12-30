'use client';

// El puente entre una vista previa (`/home/preview` o `/categoria/preview`, en el
// iframe del editor) y el admin de Hermes, por postMessage:
//
//   admin → tienda:  HIGHLIGHT_BLOCK { blockId } · CLEAR_HIGHLIGHT · SCROLL_TO_BLOCK { blockId }
//   tienda → admin:  PREVIEW_READY { bloques } · BLOCK_HOVER { blockId } · BLOCK_LEAVE { blockId } ·
//                    BLOCK_CLICK { blockId }
//
// `PREVIEW_READY` sale al montarse, en cada carga: la vista previa ya está
// dibujada, y `bloques` son los tipos que esta tienda sabe dibujar
// (`tiposQueDibuja`, el registro de PageBlocks.tsx). El editor ofrece sólo ésos.
// El editor le cree a lo que diga este aviso: no le agregues opciones
// (`refrescaSinRecargar`, `inspectorApagable`, `verComo`) que la tienda no tenga.
//
// Cada bloque es un `[data-block-id]` (lo pone components/blocks/PageBlocks.tsx).
// En el borrador de una categoría (`porIndice`) se nombran por su lugar en la
// lista: `[data-block-index]` y `blockIndex` en lugar de `blockId`.
// Sólo escucha mensajes del admin (ORIGENES_DEL_EDITOR) y sólo adentro de un
// iframe. Lo que manda son ids y tipos de bloques: nada privado.
import { useEffect } from 'react';
import { ORIGENES_DEL_EDITOR } from '@/lib/preview';

export function PuenteDelEditor({ bloques, porIndice = false }: { bloques: readonly string[]; porIndice?: boolean }) {
  useEffect(() => {
    if (window.parent === window) return;
    let resaltado: HTMLElement | null = null;
    const [clave, marca] = porIndice ? (['blockIndex', 'data-block-index'] as const) : (['blockId', 'data-block-id'] as const);
    const bloque = (id: unknown) =>
      typeof id === 'number' || typeof id === 'string'
        ? document.querySelector<HTMLElement>(`[${marca}="${CSS.escape(String(id))}"]`)
        : null;
    const resaltar = (el: HTMLElement | null) => {
      if (resaltado) {
        resaltado.style.outline = '';
        resaltado.style.outlineOffset = '';
      }
      if (el) {
        el.style.outline = '2px solid #3b82f6';
        el.style.outlineOffset = '-2px';
      }
      resaltado = el;
    };

    const alMensaje = (e: MessageEvent) => {
      if (!(ORIGENES_DEL_EDITOR as readonly string[]).includes(e.origin)) return;
      const d = e.data as { type?: unknown; blockId?: unknown; blockIndex?: unknown } | null;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'HIGHLIGHT_BLOCK') resaltar(bloque(d[clave]));
      else if (d.type === 'CLEAR_HIGHLIGHT') resaltar(null);
      else if (d.type === 'SCROLL_TO_BLOCK') {
        const el = bloque(d[clave]);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          resaltar(el);
        }
      }
    };
    window.addEventListener('message', alMensaje);

    const avisar = (type: string, lugar: number) => window.parent.postMessage({ type, [clave]: lugar }, '*');
    const quitar: Array<() => void> = [];
    document.querySelectorAll<HTMLElement>(`[${marca}]`).forEach((el) => {
      const lugar = Number(el.dataset[clave]);
      if (!Number.isFinite(lugar)) return;
      const entra = () => avisar('BLOCK_HOVER', lugar);
      const sale = () => avisar('BLOCK_LEAVE', lugar);
      const clic = () => avisar('BLOCK_CLICK', lugar);
      el.addEventListener('mouseenter', entra);
      el.addEventListener('mouseleave', sale);
      el.addEventListener('click', clic);
      quitar.push(() => {
        el.removeEventListener('mouseenter', entra);
        el.removeEventListener('mouseleave', sale);
        el.removeEventListener('click', clic);
      });
    });

    return () => {
      window.removeEventListener('message', alMensaje);
      quitar.forEach((q) => q());
      resaltar(null);
    };
  }, [porIndice]);

  // Después del efecto de arriba: cuando el editor conteste, ya se lo escucha.
  useEffect(() => {
    if (window.parent !== window) window.parent.postMessage({ type: 'PREVIEW_READY', bloques }, '*');
  }, [bloques]);
  return null;
}
