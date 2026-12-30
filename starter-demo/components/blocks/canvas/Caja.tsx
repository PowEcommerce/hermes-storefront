'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { BotonDePausa } from './BotonDePausa';
import { vigilarEfectos } from './efectos';
import styles from './Canvas.module.css';

/**
 * La caja de «Armá tu bloque» en el navegador: trae la hoja de estilos (que así
 * viaja sólo a las páginas con el bloque) y prende los efectos. Lo de adentro lo
 * dibuja el servidor y llega como `children`.
 */
export default function Caja({
  id,
  ancla,
  conPausa = false,
  children,
}: {
  id: number;
  ancla?: string;
  /** Hay algo que se mueve sin parar y nadie más pone el botón para frenarlo. */
  conPausa?: boolean;
  children: ReactNode;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => vigilarEfectos(raiz.current), [children]);
  return (
    <div ref={raiz} id={ancla} className={styles.canvas} data-canvas={id}>
      {children}
      {conPausa && <BotonDePausa />}
    </div>
  );
}
