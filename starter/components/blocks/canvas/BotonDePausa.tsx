'use client';
import { useState, type MouseEvent } from 'react';
import styles from './Canvas.module.css';

/**
 * Frena y vuelve a prender lo que se mueve solo en el bloque (el texto que
 * corre, el latido, el zoom, los slides que pasan). La marca va en el bloque
 * (`data-quieto`), que es lo que mira el CSS; `alCambiar`, para el carrusel.
 */
export function BotonDePausa({ alCambiar }: { alCambiar?: (quieto: boolean) => void }) {
  const [quieto, setQuieto] = useState(false);
  const cambiar = (e: MouseEvent<HTMLButtonElement>) => {
    setQuieto(!quieto);
    e.currentTarget.closest('[data-canvas]')?.toggleAttribute('data-quieto', !quieto);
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
