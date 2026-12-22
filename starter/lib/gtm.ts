// Google Tag Manager. El contenedor lo carga Hermes en la config de la marca
// (`storefront/config` → `checkout.config.gtm`, tag `settings`: el cambio llega
// con la purga) y es el mismo que usa el checkout. Sin contenedor no se carga
// nada. Ver components/GoogleTagManager.tsx y el README → «Google Tag Manager».
import 'server-only';
import { cache } from 'react';
import { gtmBrandFrom, gtmFrom, type GtmSettings } from '@hermesecommerce/storefront/gtm';
import { hermes } from './hermes';

/**
 * Qué contenedor cargar y desde dónde, o null. `HERMES_ENVIRONMENT` la pone el
 * hosting de Hermes (en el build y en el servidor): con ella, GTM se pide por el
 * dominio de la tienda (`/gtg/`, Google Tag Gateway); sin ella, directo a Google.
 */
export const getGtm = cache(async (): Promise<GtmSettings | null> => {
  try {
    return gtmFrom(await hermes.config.get(), { hosted: Boolean(process.env.HERMES_ENVIRONMENT) });
  } catch {
    return null; // Sin config: la tienda como siempre, sin GTM.
  }
});

/**
 * Lo que comparten los eventos de ecommerce (`gtmViewItemFrom`, …), o null si la
 * marca no tiene contenedor: ahí no se arma ninguno. No suma pedidos: es la misma
 * config que ya leyó el layout.
 */
export async function getMedicion(): Promise<{ brand: string } | null> {
  return (await getGtm()) ? { brand: gtmBrandFrom(process.env.HERMES_TENANT) } : null;
}
