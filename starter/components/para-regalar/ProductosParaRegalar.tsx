'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { CartLine } from '@hermesecommerce/storefront';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import { trackGoPersonalAddToCart } from '@hermesecommerce/storefront/gopersonal';
import { trackGtm } from '@hermesecommerce/storefront/gtm';
import { agregarParaRegalar, quitarLinea } from '@/app/carrito/actions';
import { CART_EVENT } from '@/components/CartBadge';
import { SIZES } from '@/lib/fotos';
import { medirCambioDeLinea } from '@/lib/medir-carrito';
import { estadosParaRegalar, type EstadoParaRegalar, type LineaParaRegalar, type ProductosParaRegalar as Datos } from '@/lib/para-regalar';
import { Accion, AvisoDePromocion, PrecioParaRegalar } from './piezas';
import { DetalleParaRegalar } from './DetalleParaRegalar';

type Linea = CartLine & LineaParaRegalar;

/**
 * El bloque «Productos para regalar» del carrito (app del App Store de Hermes):
 * el título de la marca y hasta 3 productos para sumar. La página lo monta sólo
 * si el carrito dice que la app está prendida. Los productos se piden desde acá,
 * con el carrito ya a la vista; si no llegan, el bloque se va.
 */
export function ProductosParaRegalar({ lineas, baseCents }: { lineas: Linea[]; baseCents: number }) {
  // undefined = todavía no llegaron; null = no hay nada para ofrecer.
  const [datos, setDatos] = useState<Datos | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    fetch('/api/carrito/regalos', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<Datos | null>) : null))
      .catch(() => null)
      .then((d) => vivo && setDatos(d));
    return () => {
      vivo = false;
    };
  }, []);

  // Reserva el lugar: que al llegar no empuje «Finalizar compra» en el celular.
  if (datos === undefined) return <div className="mt-8 min-h-48 rounded-brand bg-muted" aria-hidden="true" />;
  if (!datos) return null;
  return <BloqueParaRegalar datos={datos} lineas={lineas} baseCents={baseCents} />;
}

export function BloqueParaRegalar({ datos, lineas, baseCents }: { datos: Datos; lineas: Linea[]; baseCents: number }) {
  const id = useId();
  const [pending, start] = useTransition();
  /** El `variant_id` del último que se tocó. */
  const [tocado, setTocado] = useState<number | null>(null);
  /** `habia`: las unidades antes de tocar. */
  const [error, setError] = useState<{ variante: number; texto: string; habia: number } | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);

  const estados = estadosParaRegalar(datos.products, lineas, baseCents);
  const detalle = estados.find((e) => e.producto.variant_id === abierto);
  if (abierto !== null && !detalle) setAbierto(null);
  // Al quitar uno sin stock deja de ofrecerse y se va con su botón o su ventana: el foco pasa al título.
  const titulo = useRef<HTMLHeadingElement>(null);
  const seFue = tocado !== null && !estados.some((e) => e.producto.variant_id === tocado);
  useEffect(() => {
    if (seFue) titulo.current?.focus({ preventScroll: true });
  }, [seFue]);
  if (!estados.length) return null;

  const cambiar = (estado: EstadoParaRegalar<Linea>, cantidad: number) => {
    const { producto, lineas: suyas } = estado;
    setTocado(producto.variant_id);
    setError(null);
    start(async () => {
      const fallo = suyas.length ? await quitar(suyas) : await agregar(producto, cantidad);
      if (fallo) setError({ variante: producto.variant_id, texto: fallo, habia: estado.cantidad });
      window.dispatchEvent(new Event(CART_EVENT));
    });
  };

  const conPromo = estados.filter((e) => e.producto.promo_price_cents !== null).length;

  /** Lo que cada producto muestra igual en la lista y en el detalle. */
  const piezas = (estado: EstadoParaRegalar<Linea>) => {
    const { variant_id } = estado.producto;
    return {
      aviso: <AvisoDePromocion estado={estado} />,
      // Si las unidades cambiaron, entró aunque se haya cortado la respuesta (o ya estaba, de otra pestaña): no hay nada que avisar.
      error: error?.variante === variant_id && error.habia === estado.cantidad ? error.texto : '',
      accion: (principal: boolean) => (
        <Accion
          estado={estado}
          principal={principal}
          enCurso={pending && tocado === variant_id}
          ocupado={pending}
          onCambiar={(cantidad) => cambiar(estado, cantidad)}
        />
      ),
    };
  };

  return (
    <>
      <section className="mt-8 rounded-brand border border-border p-4 text-sm" aria-labelledby={id} data-bloque="productos-para-regalar">
        <h2 id={id} ref={titulo} tabIndex={-1} className="text-lg font-semibold">
          {datos.title}
        </h2>
        {conPromo > 1 && <p className="mt-1 text-xs text-muted-fg">El precio promocional es para un solo producto por pedido.</p>}
        <ul className="divide-y divide-border">
          {estados.map((estado) => {
            const { producto } = estado;
            const p = piezas(estado);
            return (
              <li key={producto.variant_id} className="grid grid-cols-[80px_1fr] gap-x-4 py-4 last:pb-0">
                <div className="h-28 w-20 overflow-hidden rounded-brand bg-muted">
                  {producto.images[0] && <img {...fotoProps(producto.images[0], 'miniatura', SIZES.carrito)} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />}
                </div>
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{producto.title}</p>
                  {producto.tagline && <p className="text-muted-fg">{producto.tagline}</p>}
                  <button
                    type="button"
                    className="relative underline after:absolute after:-inset-x-2 after:-inset-y-3"
                    aria-haspopup="dialog"
                    aria-label={`Ver detalle de ${producto.title}`}
                    onClick={() => setAbierto(producto.variant_id)}
                  >
                    Ver detalle
                  </button>
                  <PrecioParaRegalar estado={estado} />
                  {p.aviso}
                </div>
                <div className="col-span-2 mt-3">{p.accion(false)}</div>
                <p className="col-span-2 mt-2 text-danger empty:hidden" role="alert">
                  {!detalle && p.error}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
      {detalle && (
        <DetalleParaRegalar
          titulo={datos.title}
          estado={detalle}
          {...piezas(detalle)}
          accion={piezas(detalle).accion(true)}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </>
  );
}

/** Lo agrega y lo mide. Devuelve el mensaje de error, o '' si entró. */
async function agregar(producto: Datos['products'][number], cantidad: number): Promise<string> {
  const r = await agregarParaRegalar(producto.variant_id, cantidad).catch(() => null);
  if (!r?.ok) return r?.message ?? 'No pudimos agregarlo. Probá de nuevo.';
  const item = r.evento?.ecommerce.items?.[0];
  trackGoPersonalAddToCart({ productId: producto.item_id, quantity: item?.quantity ?? cantidad, price: item?.price ?? null });
  trackGtm(r.evento);
  return '';
}

/** Saca todas sus líneas. */
async function quitar(lineas: Linea[]): Promise<string> {
  for (const l of lineas) {
    const r = await quitarLinea(l.id).catch(() => null);
    if (!r?.ok) return r?.message ?? 'No pudimos quitarlo. Probá de nuevo.';
    medirCambioDeLinea(l, 0);
  }
  return '';
}
