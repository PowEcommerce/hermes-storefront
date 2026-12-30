'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { textoDelTope, type EstadoParaRegalar } from '@/lib/para-regalar';
import { GRATIS, formatearCentavos } from '@/lib/precios';
import styles from './ParaRegalar.module.css';

/** El precio de hoy o, si le toca la promoción, el normal tachado y el promocional. */
export function PrecioParaRegalar({ estado }: { estado: EstadoParaRegalar }) {
  const { producto, promoCents, cantidad } = estado;
  const normal = formatearCentavos(producto.price_cents);
  if (promoCents === null) return <p className={styles.precio}>{normal}</p>;
  return (
    <p className={styles.precio}>
      <span className="ui-solo-lectores">Precio normal: </span>
      <s className={styles.tachado}>{normal}</s> <span className="ui-solo-lectores">Precio promocional: </span>
      <span>{promoCents === 0 ? GRATIS : formatearCentavos(promoCents)}</span>
      {cantidad > 1 && <span className={styles.nota}> 1 unidad; las demás, {normal}</span>}
    </p>
  );
}

/** Cuánto falta para el precio promocional, o por qué lo tiene. */
export function AvisoDePromocion({ estado }: { estado: EstadoParaRegalar }) {
  const { aviso, leSacaLaPromoA } = estado;
  if (!aviso) return null;
  if (aviso.tipo === 'falta')
    return (
      <p className={styles.aviso}>
        Te faltan {formatearCentavos(aviso.faltanCents)} para que te salga {aviso.promoCents === 0 ? 'gratis' : formatearCentavos(aviso.promoCents)}
      </p>
    );
  return (
    <p className={`${styles.aviso} ${styles.alcanzado}`}>
      {aviso.promoCents === 0 ? 'Sin cargo' : 'Precio promocional'} por superar {formatearCentavos(aviso.minimoCents)}
      {leSacaLaPromoA && `. Si lo agregás, ${leSacaLaPromoA} vuelve a su precio normal`}
    </p>
  );
}

/**
 * Agregar (con la cantidad, si admite más de una) o quitar. Es siempre el mismo
 * botón: al cambiar de «Agregar» a «Quitar» no pierde el foco.
 */
export function Accion({
  estado,
  principal,
  enCurso,
  ocupado,
  onCambiar,
}: {
  estado: EstadoParaRegalar;
  /** En el detalle: el botón lleno, a todo el ancho. */
  principal: boolean;
  /** Se está agregando o quitando este producto. */
  enCurso: boolean;
  /** Se está agregando o quitando alguno. */
  ocupado: boolean;
  onCambiar: (cantidad: number) => void;
}) {
  const { producto, cantidad, maximo } = estado;
  const [elegida, setElegida] = useState(1);
  const agregado = cantidad > 0;
  // El tope baja si la compra baja: lo elegido nunca lo pasa.
  const aAgregar = Math.min(elegida, maximo);
  return (
    <div className={`${styles.accion} ${principal ? styles.accionPrincipal : ''}`}>
      <p className={styles.agregado} role="status">
        {agregado && (
          <>
            <Check size={16} strokeWidth={2} aria-hidden="true" /> {cantidad > 1 ? `${cantidad} agregados` : 'Agregado'}
          </>
        )}
      </p>
      {!agregado && <p className={styles.tope}>{textoDelTope(maximo)}</p>}
      <div className={styles.controles}>
        {!agregado && maximo > 1 && (
          <select
            className={styles.cantidad}
            aria-label={`Cantidad de ${producto.title}`}
            value={aAgregar}
            disabled={ocupado}
            onChange={(e) => setElegida(Number(e.target.value))}
          >
            {Array.from({ length: maximo }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className={`ui-boton ${agregado || !principal ? 'ui-boton--secundario' : ''} ${principal ? '' : 'ui-boton--chico'} ${styles.boton}`}
          aria-label={principal ? undefined : `${agregado ? 'Quitar' : 'Agregar'} ${producto.title}`}
          // `aria-disabled` y no `disabled`: un botón con el foco que se apaga lo pierde.
          aria-disabled={ocupado || undefined}
          onClick={() => {
            if (!ocupado) onCambiar(aAgregar);
          }}
        >
          {agregado ? (enCurso ? 'Quitando…' : 'Quitar') : enCurso ? 'Agregando…' : principal ? 'Agregar al carrito' : 'Agregar'}
        </button>
      </div>
    </div>
  );
}
