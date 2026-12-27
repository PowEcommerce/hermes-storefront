'use client';
import { useCallback, useSyncExternalStore, type CSSProperties } from 'react';
import styles from './CuentaRegresiva.module.css';

const ROTULOS = [
  ['día', 'días'],
  ['hora', 'horas'],
  ['min', 'min'],
  ['seg', 'seg'],
] as const;

/** Días, horas, minutos y segundos. */
const porUnidad = (s: number) => [Math.floor(s / 86_400), Math.floor(s / 3_600) % 24, Math.floor(s / 60) % 60, s % 60];

/** Lo que falta, para un lector de pantalla: sin los segundos, que leídos no sirven. */
function enPalabras([dias, horas, minutos]: number[]): string {
  const partes = [
    [dias, 'día', 'días'],
    [horas, 'hora', 'horas'],
    [minutos, 'minuto', 'minutos'],
  ] as const;
  const dichas = partes.filter(([n]) => n > 0).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return dichas.length ? `Falta: ${dichas.join(', ')}` : 'Falta menos de un minuto';
}

/**
 * El reloj de la pieza «Cuenta regresiva». Los números se calculan en el
 * navegador (en el HTML, que queda en caché, nacerían viejos): el servidor deja
 * unos ceros invisibles con el lugar justo, así nada salta. Al llegar a cero no
 * dibuja nada y el CSS muestra el texto de después, si hay.
 */
export default function CuentaRegresiva({ hasta, cifras, color }: { hasta: number; cifras: number; color?: string }) {
  const cadaSegundo = useCallback(
    (avisar: () => void) => {
      const id = window.setInterval(() => {
        avisar();
        if (Date.now() >= hasta) window.clearInterval(id);
      }, 1000);
      return () => window.clearInterval(id);
    },
    [hasta],
  );
  const faltan = useSyncExternalStore<number | null>(
    cadaSegundo,
    () => Math.max(0, Math.floor((hasta - Date.now()) / 1000)),
    () => null,
  );
  if (faltan === 0) return null;

  const valores = porUnidad(faltan ?? 0);
  return (
    <div className={styles.cuenta} data-cuenta="" role="timer" style={color ? { color } : undefined}>
      <span className={styles.paraElLector}>{faltan === null ? 'Cuenta regresiva' : enPalabras(valores)}</span>
      <div className={styles.numeros} aria-hidden="true" data-esperando={faltan === null ? '' : undefined}>
        {ROTULOS.map(([singular, plural], i) => {
          const lugar = i === 0 ? cifras : 2;
          return (
            <span key={plural} className={styles.unidad} style={{ '--cifras': lugar } as CSSProperties}>
              <span className={styles.numero}>{String(valores[i]).padStart(faltan === null ? lugar : 2, '0')}</span>
              <span className={styles.rotulo}>{valores[i] === 1 ? singular : plural}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
