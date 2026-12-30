import type { Metadata } from 'next';
import Link from 'next/link';
import type { Cart } from '@hermesecommerce/storefront';
import { goPersonalCartLines } from '@hermesecommerce/storefront/gopersonal';
import { gtmBeginCheckoutFrom, gtmViewCartFrom } from '@hermesecommerce/storefront/gtm';
import { hermes } from '@/lib/hermes';
import { leerCarrito } from '@/lib/cookies';
import { getMedicion } from '@/lib/gtm';
import { mensajeDeError, mensajeDeErrorDeUrl } from '@/lib/errors';
import type { CarritoParaRegalar } from '@/lib/para-regalar';
import { formatearCentavos, normalizarMonto } from '@/lib/precios';
import { CartLine } from '@/components/CartLine';
import { GoPersonalCarrito } from '@/components/GoPersonal';
import { AvisoDelLink } from '@/components/CarritoPorLink';
import { CouponForm } from '@/components/CouponForm';
import { ProductosParaRegalar } from '@/components/para-regalar/ProductosParaRegalar';
import { FormDeCompra, MedirVista } from '@/components/Medir';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata: Metadata = { title: 'Carrito' };

// El carrito nunca se cachea: depende de la cookie del comprador.
export default async function CarritoPage({ searchParams }: PageProps<'/carrito'>) {
  // ?error= trae sólo un código (lo pone la action del checkout): nunca texto de la API.
  const error = mensajeDeErrorDeUrl((await searchParams).error);
  const token = await leerCarrito();
  let cart: Cart | null = null;
  let fallo: string | null = null;
  try {
    cart = await hermes.cart.get(token);
  } catch (e) {
    fallo = mensajeDeError(e, 'No pudimos cargar tu carrito.');
  }

  if (fallo)
    return (
      <div className="ui-pagina">
        <p className="text-danger">{fallo}</p>
      </div>
    );
  if (!cart?.has_entries)
    return (
      <div className="ui-pagina py-24 text-center">
        {cart && <GoPersonalCarrito lineas={[]} />}
        <AvisoDelLink />
        <h1 className="ui-t-titulo mb-6">Tu carrito está vacío</h1>
        <Link href="/" className="btn">
          Seguir comprando
        </Link>
      </div>
    );

  const medir = await getMedicion();
  // Sólo viene con la app «Productos para regalar» prendida: sin ella no se pide nada.
  const baseParaRegalar = (cart as CarritoParaRegalar).gift_products_base_cents;
  return (
    <div className="ui-pagina grid gap-10 md:grid-cols-[1fr_300px] lg:grid-cols-[1fr_380px]">
      <section>
        <GoPersonalCarrito lineas={goPersonalCartLines(cart.items)} />
        <MedirVista evento={medir && gtmViewCartFrom(cart)} />
        <h1 className="ui-t-titulo mb-6">Carrito</h1>
        <AvisoDelLink />
        {error && (
          <p role="alert" className="mb-4 rounded-brand border border-danger p-3 text-sm text-danger">
            {error}
          </p>
        )}
        <ul className="divide-y divide-border border-y border-border">
          {cart.items.map((l) => (
            <CartLine key={l.id} line={l} />
          ))}
        </ul>
        {typeof baseParaRegalar === 'number' && <ProductosParaRegalar lineas={cart.items} baseCents={baseParaRegalar} />}
      </section>

      <aside className="h-fit space-y-4 bg-muted p-6 md:sticky md:top-[104px]">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{formatearCentavos(cart.subtotal_cents)}</dd>
          </div>
          {cart.discount_cents > 0 && (
            <div className="flex justify-between text-accent">
              <dt>Descuento</dt>
              <dd>-{formatearCentavos(cart.discount_cents)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-fg pt-3 text-lg font-medium">
            <dt>Total</dt>
            <dd>{formatearCentavos(cart.total_cents)}</dd>
          </div>
        </dl>
        {cart.free_shipping ? (
          <p className="text-sm text-accent">¡Tenés envío gratis!</p>
        ) : cart.free_amount ? (
          <p className="text-sm text-muted-fg">Te faltan {normalizarMonto(cart.free_amount)} para el envío gratis.</p>
        ) : null}
        <CouponForm code={cart.coupon_code} />
        <FormDeCompra evento={medir && gtmBeginCheckoutFrom(cart)}>
          <SubmitButton className="btn w-full" pendingText="Yendo al checkout…">
            Finalizar compra
          </SubmitButton>
        </FormDeCompra>
        <p className="text-center text-xs text-muted-fg">El pago se hace en el checkout seguro de la marca.</p>
      </aside>
    </div>
  );
}
