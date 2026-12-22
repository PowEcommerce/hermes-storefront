// La barra de carga al navegar. La marca la prende, la apaga y le elige el color
// en Hermes (`storefront/config` → `navigation_progress`, tag `settings`: el
// cambio llega con la purga). Sin dato: prendida, con
// `--navigation-progress-color` (app/globals.css).
import 'server-only';
import { cache } from 'react';
import { navigationProgressFrom, type NavigationProgressSettings } from '@hermesecommerce/storefront';
import { hermes } from './hermes';

/** Las props de <NavigationProgress />. No suma pedidos: es la config que ya lee el layout. */
export const getNavigationProgress = cache(async (): Promise<NavigationProgressSettings> => {
  try {
    return navigationProgressFrom(await hermes.config.get());
  } catch {
    return navigationProgressFrom(null); // Sin config: la barra de siempre.
  }
});
