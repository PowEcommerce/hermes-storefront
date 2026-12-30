// Las páginas de la tienda (/productos/x, /categorias/x…) que la marca dio de
// baja (410) y ya no existen. Next no puede contestar 410 desde una página, así
// que lo hace el middleware con esta lista, sin pedirla en cada visita: queda 5
// minutos en el borde y otros 5 en la memoria del servidor. Una baja nueva tarda
// en verse, entonces, hasta unos 10. Una que hoy existe no viene en la lista.
import { conCacheDelBorde, pedirBajas, TTL_SEGUNDOS } from './redirecciones';

const DE_LA_TIENDA = /^\/(productos|categorias|pages|info)\/[^/]+$/;
/** Si la lista falla, se reintenta recién después de esto (la página responde igual). */
const REINTENTO_MS = 60_000;

let enMemoria: { hasta: number; rutas: ReadonlySet<string> } | null = null;

export async function estaDadaDeBaja(ruta: string): Promise<boolean> {
  const r = ruta.replace(/^(\/categorias\/[^/]+)\/pagina\/.*$/, '$1');
  if (!DE_LA_TIENDA.test(r)) return false;
  if (!enMemoria || enMemoria.hasta < Date.now()) {
    try {
      const rutas = await conCacheDelBorde('bajas', pedirBajas);
      enMemoria = { hasta: Date.now() + TTL_SEGUNDOS * 1000, rutas: new Set(rutas) };
    } catch (e) {
      console.error('[hermes] páginas dadas de baja:', e instanceof Error ? e.message : e);
      enMemoria = { hasta: Date.now() + REINTENTO_MS, rutas: enMemoria?.rutas ?? new Set() };
    }
  }
  if (!enMemoria.rutas.size) return false;
  try {
    return enMemoria.rutas.has(decodeURIComponent(r).normalize('NFC').toLowerCase());
  } catch {
    return false;
  }
}
