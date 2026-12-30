import { gtmScript } from '@hermesecommerce/storefront/gtm';
import { getGtm } from '@/lib/gtm';
import { RUTAS_DE_PREVIEW } from '@/lib/preview';

/**
 * Carga Google Tag Manager si la marca tiene un contenedor. Va al principio del
 * <body>: es un <script> inline (y no next/script) para escuchar el primer gesto
 * desde antes de hidratar. GTM se baja recién con ese gesto, así que no pesa en
 * la primera carga. Las vistas previas del editor no miden.
 */
export async function GoogleTagManager() {
  const gtm = await getGtm();
  if (!gtm) return null;
  return <script id="gtm" dangerouslySetInnerHTML={{ __html: gtmScript(gtm, { skipPaths: [...RUTAS_DE_PREVIEW] }) }} />;
}
