/**
 * El hosting de Hermes, visto desde la tienda: el binding `HERMES_CACHE` y lo que
 * se recuerda de cada pedido. Lo usan `opennext.ts` y `next.ts`, que terminan en
 * archivos distintos: por eso se hablan por el pedido y no por una variable.
 */

declare const process: { env: Record<string, string | undefined> };

export interface Marca {
  tag: string;
  stale?: number;
  expire?: number;
}

/** Lo que el hosting le ofrece a la tienda. */
export interface Hosting {
  leer(clave: string): Promise<{ texto: string; en: number } | null>;
  guardar(clave: string, texto: string, datos: { en: number; ruta: string; tags: string[] }): Promise<boolean>;
  borrar(clave: string): Promise<void>;
  /** Sólo los tags que se purgaron alguna vez. null = caché apagada. */
  estados(tags: string[]): Promise<Array<[string, number | null, number | null]> | null>;
  purgar(marcas: Marca[], llave?: string): Promise<number>;
  revalidar(m: { host: string; ruta: string; llave?: string }): Promise<void>;
}

interface Contexto {
  env?: Record<string, unknown>;
  ctx?: { waitUntil(p: Promise<unknown>): void };
}

/** Lo que OpenNext recuerda de cada pedido, más lo nuestro. */
export interface Pedido {
  /** De OpenNext: es una página que se rearma por detrás. */
  isISRRevalidation?: boolean;
  /** Cuándo empezó. */
  hermesInicio?: number;
  /** De cuándo es lo más viejo que se creyó de un tag mientras se armaba. */
  hermesTags?: number;
  /** La API falló en el medio (lo anota `http.ts`). */
  hermesFalla?: boolean;
  /** Lo que ya se esperó al hosting. */
  hermesEspera?: { gastado: number; abiertas: number; desde: number };
  /** Los tags que el webhook ya purgó en el hosting. */
  hermesPurgados?: string[];
}

const g = globalThis as unknown as Record<string | symbol, unknown>;
const CONTEXTO = Symbol.for('__cloudflare-context__');

export const contexto = (): Contexto => (g[CONTEXTO] as Contexto | undefined) ?? {};
export const hosting = (): Hosting | undefined => contexto().env?.HERMES_CACHE as Hosting | undefined;
export const pedido = (): Pedido | undefined =>
  (g.__openNextAls as { getStore?: () => Pedido | undefined } | undefined)?.getStore?.();

/** Una purga no apura a nadie, pero tampoco puede quedar esperando para siempre. */
const TOPE_DE_PURGA_MS = 4_000;

export class SinRespuesta extends Error {}

export async function conTope<T>(p: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, no) => {
        reloj = setTimeout(() => no(new SinRespuesta(`sin respuesta en ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Purga en el hosting, para todas las instancias. Tira si no se pudo: una purga
 * perdida es un precio viejo. Se intenta dos veces.
 */
export async function purgarEnElHosting(marcas: Marca[]): Promise<void> {
  const h = hosting();
  if (!h || !marcas.length) return;
  const purgar = () => conTope(h.purgar(marcas, process.env.NEXT_PREVIEW_MODE_ID), TOPE_DE_PURGA_MS);
  await purgar().catch(purgar);
}
