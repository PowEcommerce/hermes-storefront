/**
 * La barra de carga que la marca eligió en Hermes (`GET /api/v2/storefront/config`
 * → `navigation_progress: { enabled, color }`, tag `settings`: el cambio llega
 * con la purga).
 *
 * Va aparte de `./navigation` porque aquello es de cliente (`'use client'`) y
 * esto lo llama el layout, en el servidor.
 */

/** Lo que recibe `<NavigationProgress />`. */
export interface NavigationProgressSettings {
  enabled: boolean;
  /** `#rgb` o `#rrggbb`; null = el color de la tienda (`--navigation-progress-color`). */
  color: string | null;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** El color si es `#RGB` o `#RRGGBB`; si no, null. Va a un estilo: nada más pasa. */
export function hexColor(v: unknown): string | null {
  return typeof v === 'string' && HEX.test(v) ? v : null;
}

/**
 * La respuesta de `config.get()` (o cualquier cosa) → las props de
 * `<NavigationProgress />`. Sólo un `enabled: false` la apaga: sin
 * `navigation_progress`, sin config o con una forma rara, va prendida y con el
 * color de la tienda. No tira.
 */
export function navigationProgressFrom(config: unknown): NavigationProgressSettings {
  const n = (config as { navigation_progress?: unknown } | null | undefined)?.navigation_progress as
    | { enabled?: unknown; color?: unknown }
    | null
    | undefined;
  return { enabled: n?.enabled !== false, color: hexColor(n?.color) };
}
