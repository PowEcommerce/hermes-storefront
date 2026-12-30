'use client';

// Go Personal en el navegador. <GoPersonal> va una vez en el layout (sólo con
// la app prendida): carga el SDK después de montar (no bloquea el render) y en
// cada navegación pide el contenido de la página (home, categorías, búsqueda,
// checkout) y aplica el login/logout que dejó el servidor. La PDP y el
// carrito mandan su propio contexto con <GoPersonalProducto> y
// <GoPersonalCarrito>. La intención de salida la maneja el SDK solo (pop-ups
// configurados en Go Personal). Sin la app, los track* no mandan nada.
import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  consumeGoPersonalIdentity,
  goPersonalContextFor,
  goPersonalPage,
  loadGoPersonal,
  trackGoPersonalCart,
  trackGoPersonalProductView,
  type GoPersonalCartLine,
} from '@hermesecommerce/storefront/gopersonal';
import { ROUTES } from '@/lib/links';

/** Dónde están la ficha y las categorías en esta tienda: sin esto, Go Personal las toma por páginas desconocidas. */
const RUTAS = { product: ROUTES.product(''), category: ROUTES.category('') };

export function GoPersonal({ clientId }: { clientId: string }) {
  useEffect(() => {
    loadGoPersonal(clientId);
  }, [clientId]);

  // El Suspense es por useSearchParams: sin él, las páginas estáticas no compilan.
  return (
    <Suspense fallback={null}>
      <GoPersonalPagina />
    </Suspense>
  );
}

/** Una llamada por vista. Otra búsqueda es otra vista: ahí sólo cambia `?q=`. */
export function GoPersonalPagina() {
  const pathname = usePathname();
  const busqueda = useSearchParams().get('q');

  useEffect(() => {
    consumeGoPersonalIdentity();
    goPersonalPage(goPersonalContextFor(pathname, RUTAS));
  }, [pathname, busqueda]);

  return null;
}

/** En la PDP: el contenido de la PDP y la vista del producto. */
export function GoPersonalProducto({ productId }: { productId: number | string }) {
  useEffect(() => {
    trackGoPersonalProductView(productId);
  }, [productId]);
  return null;
}

/** En el carrito: el contenido de la página `cart` y el estado del carrito (vacío = clean-cart). */
export function GoPersonalCarrito({ lineas }: { lineas: GoPersonalCartLine[] }) {
  // El estado se re-manda cuando cambian las líneas (la página se re-renderiza
  // después de cada cambio); el contenido se pide una vez, al abrir el carrito.
  const clave = JSON.stringify(lineas);
  const pedido = useRef(false);
  useEffect(() => {
    trackGoPersonalCart(JSON.parse(clave) as GoPersonalCartLine[], { page: !pedido.current });
    pedido.current = true;
  }, [clave]);
  return null;
}
