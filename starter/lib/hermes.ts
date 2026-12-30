// Cliente de Hermes para el SERVIDOR (Server Components, Server Actions,
// Route Handlers). Lleva el token privado (psk_): `server-only` hace fallar el
// build si algún componente 'use client' lo importa.
//
// Viene de `@hermesecommerce/storefront/next`: cada GET cacheable sale con
// `next: { tags, revalidate }` (tags y TTL de la spec), y la ruta
// app/api/hermes/revalidate purga esos tags cuando Hermes avisa.
import 'server-only';
import type { FetchLike } from '@hermesecommerce/storefront';
import { createStorefrontClient } from '@hermesecommerce/storefront/next';
import { direccionRechazada } from './api-directa';

const vacio = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

/** Cuánto se espera una lectura. Más que esto es una falla: la página da error, sin caché, y no un «no existe». */
const ESPERA_MS = 6000;

/** Las que no llevan cuerpo. */
const SIN_CUERPO = new Set([204, 205, 304]);

/** La respuesta con el cuerpo ya leído: el tope lo tiene que cubrir también. */
async function entera(pedido: Promise<Response>): Promise<Response> {
  const res = await pedido;
  const headers = new Headers(res.headers);
  // Ya viene descomprimido.
  headers.delete('content-encoding');
  headers.delete('content-length');
  const cuerpo = await res.arrayBuffer();
  return new Response(SIN_CUERPO.has(res.status) ? null : cuerpo, { status: res.status, statusText: res.statusText, headers });
}

/**
 * `fetch` con ese tope, del pedido a la última letra. No corta las escrituras
 * (un carrito o un checkout que tarda puede haber salido bien) ni lo que ya trae
 * su propio `signal`. Es una carrera y no un `signal` porque con él React
 * repetiría el pedido que comparten la página y sus metadatos.
 *
 * Una dirección que la API no acepta (lib/api-directa.ts) es un «no existe».
 */
const conTope: FetchLike = async (url, init) => {
  // El global se busca en cada pedido: Next lo reemplaza por el que guarda en caché.
  const pedido = globalThis.fetch(url, init);
  if (!/^(GET|HEAD)$/i.test(init?.method ?? 'GET')) return pedido;
  const res = await (init?.signal ? pedido : aTiempo(entera(pedido)));
  return direccionRechazada(res, url) ? Response.json({ error: 'No existe' }, { status: 404 }) : res;
};

function aTiempo<T>(pedido: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const corte = new Promise<never>((_, cortar) => {
    reloj = setTimeout(() => cortar(new Error(`no contestó en ${ESPERA_MS / 1000} segundos`)), ESPERA_MS);
  });
  return Promise.race([pedido, corte]).finally(() => clearTimeout(reloj));
}

export const hermes = createStorefrontClient({
  tenant: vacio(process.env.HERMES_TENANT),
  publicToken: vacio(process.env.HERMES_PUBLIC_TOKEN),
  privateToken: vacio(process.env.HERMES_PRIVATE_TOKEN),
  apiUrl: vacio(process.env.HERMES_API_URL),
  fetch: conTope,
});

/** ¿Hay token privado? Sin él no se puede leer el estado de una checkout session. */
export const tienePrivado = Boolean(vacio(process.env.HERMES_PRIVATE_TOKEN));
