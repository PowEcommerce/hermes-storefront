// Cuánto mide una foto del CDN de la marca. La API de Hermes no lo dice, y sin
// eso el navegador no puede reservar su lugar: la página se pinta, llega la foto
// y empuja lo de abajo.
import 'server-only';
import { cache } from 'react';

export interface Medidas {
  width: number;
  height: number;
}

/** El CDN de Hermes: el único que contesta las medidas. */
const CDN = '.powcdn.com';

/** Cuánto se espera: la foto sale sin su lugar reservado antes que demorar la página. */
const ESPERA_MS = 2000;
/** Si no se pudo medir, cuándo se vuelve a probar: un CDN lento no puede demorar todas las visitas. */
const REINTENTO_MS = 60_000;

/**
 * Las ya medidas, en la memoria del servidor. Una foto nunca cambia de medidas
 * (cada una que se sube tiene una dirección nueva), y no todos los hostings
 * guardan los `fetch` entre visitas: sin esto se pedirían en cada una.
 */
const YA_MEDIDAS = new Map<string, { medidas?: Medidas; hasta: number }>();
const TOPE = 1000;

/**
 * Cuántas se miden por página, como mucho: el hosting admite 50 pedidos por
 * visita, y también cuentan los de los datos. Las que quedan afuera salen sin su
 * lugar reservado y se miden en las visitas siguientes.
 */
const POR_PAGINA = 20;
/** Las medidas en este dibujo de la página. */
const deEstaPagina = cache(() => ({ medidas: 0 }));

/** Las medidas del archivo, o `undefined` si no se pueden saber. NUNCA tira. */
export const medidasDeFoto = cache(async (url: string): Promise<Medidas | undefined> => {
  const ya = YA_MEDIDAS.get(url);
  if (ya && ya.hasta > Date.now()) return ya.medidas;
  const pagina = deEstaPagina();
  if (!esDelCdn(url) || pagina.medidas >= POR_PAGINA) return undefined;
  pagina.medidas++;
  const medidas = await pedirMedidas(url);
  if (YA_MEDIDAS.size >= TOPE) YA_MEDIDAS.delete(YA_MEDIDAS.keys().next().value!);
  YA_MEDIDAS.set(url, { medidas, hasta: medidas ? Infinity : Date.now() + REINTENTO_MS });
  return medidas;
});

function esDelCdn(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(CDN);
  } catch {
    return false;
  }
}

/** `format=json` devuelve ~100 bytes en lugar de la foto. */
async function pedirMedidas(url: string): Promise<Medidas | undefined> {
  try {
    const foto = new URL(url);
    const r = await fetch(`${foto.origin}/cdn-cgi/image/format=json${foto.pathname}`, {
      next: { revalidate: 31_536_000 },
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (!r.ok) {
      // Sin leerla, la respuesta retiene una de las pocas conexiones del worker.
      await r.body?.cancel();
      return undefined;
    }
    const { original } = (await r.json()) as { original?: Partial<Medidas> };
    return original?.width && original.height ? { width: original.width, height: original.height } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * El `width`/`height` del <img> (compu) y del <source> (celular). Si la de
 * celular no se pudo medir, tampoco va la de compu: en el teléfono reservaría
 * esa proporción, que es otra.
 */
export async function lugarDeLasFotos(compu: string, celular: string | null): Promise<{ compu?: Medidas; celular?: Medidas }> {
  if (!celular) return { compu: await medidasDeFoto(compu) };
  const [c, m] = await Promise.all([medidasDeFoto(compu), medidasDeFoto(celular)]);
  return m ? { compu: c, celular: m } : {};
}
