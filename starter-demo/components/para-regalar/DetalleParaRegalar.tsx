'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import { useBloquearScroll } from '@/lib/hooks';
import { SIZES } from '@/lib/fotos';
import { sinImpuestosCents, type EstadoParaRegalar } from '@/lib/para-regalar';
import { formatearCentavos } from '@/lib/precios';
import { PrecioParaRegalar } from './piezas';
import styles from './ParaRegalar.module.css';

/**
 * «Ver detalle»: fotos, descripción y precio sin salir del carrito. Una ventana
 * en compu y una hoja desde abajo en el celular. Es un `<dialog>` modal: el
 * navegador encierra el foco, cierra con Escape y devuelve el foco al link.
 * Agregar o quitar no la cierra: el resultado se ve ahí mismo.
 */
export function DetalleParaRegalar({
  titulo,
  estado,
  aviso,
  error,
  accion,
  onCerrar,
}: {
  /** El título del bloque, arriba del nombre. */
  titulo: string;
  estado: EstadoParaRegalar;
  aviso: ReactNode;
  error: string;
  accion: ReactNode;
  onCerrar: () => void;
}) {
  const { producto } = estado;
  const sinImpuestos = sinImpuestosCents(estado);
  const ventana = useRef<HTMLDialogElement>(null);
  const id = useId();
  useBloquearScroll(true);
  useEffect(() => {
    if (!ventana.current?.open) ventana.current?.showModal();
  }, []);
  const cerrar = () => ventana.current?.close();

  return (
    <dialog
      ref={ventana}
      className={styles.detalle}
      aria-labelledby={id}
      onClose={onCerrar}
      onClick={(e) => e.target === e.currentTarget && cerrar()}
    >
      <div className={styles.caja}>
        <button type="button" className={styles.cerrar} aria-label="Cerrar" onClick={cerrar}>
          <X size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <div className={styles.cuerpo}>
          <Fotos fotos={producto.images} nombre={producto.title} />
          <div className={styles.info}>
            <p className={styles.volanta}>{titulo}</p>
            <h2 id={id} className="ui-t-titulo">
              {producto.title}
            </h2>
            {producto.tagline && <p className={styles.bajada}>{producto.tagline}</p>}
            <PrecioParaRegalar estado={estado} />
            {sinImpuestos !== null && <p className={styles.tope}>Precio sin impuestos nacionales: {formatearCentavos(sinImpuestos)}</p>}
            {aviso}
            {producto.description && <div className={`prose-html ${styles.descripcion}`} dangerouslySetInnerHTML={{ __html: producto.description }} />}
          </div>
        </div>
        <div className={styles.pie}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          {accion}
        </div>
      </div>
    </dialog>
  );
}

/** Las fotos: una tira que se desliza con el dedo, con flechas. */
function Fotos({ fotos, nombre }: { fotos: string[]; nombre: string }) {
  const tira = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  if (!fotos.length) return null;
  const ir = (paso: number) => {
    const el = tira.current;
    el?.scrollTo({ left: ((actual + paso + fotos.length) % fotos.length) * el.clientWidth });
  };
  return (
    <div className={styles.fotos}>
      <div
        ref={tira}
        className={styles.tira}
        onScroll={(e) => setActual(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
      >
        {fotos.map((src, i) => (
          <img key={src} {...fotoProps(src, 'ficha', SIZES.detalle)} alt={i === 0 ? nombre : `${nombre}, foto ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
        ))}
      </div>
      {fotos.length > 1 && (
        <div className={styles.flechas}>
          <button type="button" aria-label="Foto anterior" onClick={() => ir(-1)}>
            <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <span aria-live="polite">
            <span className="ui-solo-lectores">Foto </span>
            {actual + 1} de {fotos.length}
          </span>
          <button type="button" aria-label="Foto siguiente" onClick={() => ir(1)}>
            <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
