'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { trackGtm } from '@hermesecommerce/storefront/gtm';
import { armarDesdeLink, recuperarDesdeLink, type ResultadoDeLink } from '@/app/carrito/actions';
import type { Aviso } from '@/lib/aviso-de-carrito';
import { CART_EVENT } from './CartBadge';

const CLAVE = 'hermes:aviso-de-carrito';

/**
 * Arma o recupera el carrito al abrir la página y sigue a `/carrito`, que
 * reemplaza a ésta en el historial: volver atrás o recargar no lo repite.
 */
export function CarritoPorLink({ items, skus, recupero, destino }: { items?: string; skus?: string; recupero?: boolean; destino: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const pedido = useRef(false);

  const armar = useCallback(async () => {
    setError('');
    let r: ResultadoDeLink;
    try {
      r = recupero ? await recuperarDesdeLink() : await armarDesdeLink({ items, skus });
    } catch {
      r = { ok: false, message: 'No pudimos armar tu carrito. Probá de nuevo.' };
    }
    if (!r.ok) return setError(r.message);
    for (const e of r.eventos) trackGtm(e);
    window.dispatchEvent(new Event(CART_EVENT));
    try {
      if (r.aviso) sessionStorage.setItem(CLAVE, JSON.stringify(r.aviso));
    } catch {
      // Sin almacenamiento: el carrito se ve igual, sin el aviso.
    }
    router.replace(destino);
  }, [items, skus, recupero, destino, router]);

  useEffect(() => {
    // Una vez por visita, aunque React monte dos veces.
    if (pedido.current) return;
    pedido.current = true;
    void armar();
  }, [armar]);

  return (
    <div className="py-16 text-center">
      <h1 className="mb-6 text-2xl font-semibold" role="status">
        {error || 'Estamos armando tu carrito…'}
      </h1>
      {error && (
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" className="btn" onClick={() => void armar()}>
            Probar de nuevo
          </button>
          <Link href="/" className="btn-outline">
            Ir a la tienda
          </Link>
        </div>
      )}
      <noscript>
        <p>
          Para armar tu carrito hace falta JavaScript. <Link href="/">Ir a la tienda</Link>
        </p>
      </noscript>
    </div>
  );
}

/** En el carrito: qué no entró del link. Se muestra una vez. */
export function AvisoDelLink() {
  const [aviso, setAviso] = useState<Aviso | null>(null);

  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(CLAVE);
      if (!guardado) return;
      sessionStorage.removeItem(CLAVE);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage sólo existe en el navegador
      setAviso(JSON.parse(guardado) as Aviso);
    } catch {
      // Sin almacenamiento no hay aviso.
    }
  }, []);

  if (!aviso) return null;
  return (
    <div role="status" className="mb-6 rounded-brand border border-border p-4 text-left text-sm">
      <p className="font-medium">{aviso.titulo}</p>
      <ul className="mt-2 space-y-1 text-muted-fg">
        {aviso.detalles.map((d) => (
          <li key={d.texto}>
            {d.href ? (
              <Link href={d.href} className="underline">
                {d.texto}
              </Link>
            ) : (
              d.texto
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
