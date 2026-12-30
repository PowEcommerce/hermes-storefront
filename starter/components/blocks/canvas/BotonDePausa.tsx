'use client';
import { useState, type MouseEvent } from 'react';
import { frenar } from './efectos';
import styles from './Canvas.module.css';

/**
 * Frena y vuelve a prender lo que se mueve solo en el bloque: el texto que
 * corre, el latido, el zoom, los videos y, con `alCambiar`, los slides que pasan.
 */
export function BotonDePausa({ alCambiar }: { alCambiar?: (quieto: boolean) => void }) {
  const [quieto, setQuieto] = useState(false);
  const cambiar = (e: MouseEvent<HTMLButtonElement>) => {
    setQuieto(!quieto);
    const bloque = e.currentTarget.closest('[data-canvas]');
    if (bloque) frenar(bloque, !quieto);
    alCambiar?.(!quieto);
  };
  return (
    <button type="button" className={styles.pausa} onClick={cambiar} aria-label={quieto ? 'Reanudar el movimiento' : 'Frenar el movimiento'}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor">
        <path d={quieto ? 'M4 2.5v11l9-5.5z' : 'M4 2.5h3v11H4zM9 2.5h3v11H9z'} />
      </svg>
    </button>
  );
}
