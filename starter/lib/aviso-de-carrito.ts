// Qué se le dice a quien abre un link que arma o recupera su carrito, según lo
// que contestó la API por cada producto. Funciones puras.
import { ROUTES } from './links';

/** Un producto del link, como lo devuelven `cart/build` y `cart/recover_order`. */
export interface ProductoDelLink {
  title?: string | null;
  slug?: string | null;
  properties?: string[];
  requested?: number;
  quantity?: number;
  status?: string;
  /** Por qué quedó esa cantidad (sólo `cart/build`). */
  reason?: string | null;
}

export interface Aviso {
  titulo: string;
  detalles: { texto: string; href?: string }[];
}

const nombreDe = (p: ProductoDelLink) => {
  const titulo = p.title?.trim();
  if (!titulo) return null;
  const props = (p.properties ?? []).filter(Boolean).join(' / ');
  return props ? `${titulo} (${props})` : titulo;
};

const entro = (p: ProductoDelLink) => p.status === 'agregado' || p.status === 'cantidad_ajustada';

/**
 * null = entró todo: el carrito ya lo muestra, no hace falta decir nada.
 * `sobraron`: el link traía más productos de los que la API agrega de una vez.
 */
export function avisoDeLosProductos(productos: ProductoDelLink[], sobraron = false): Aviso | null {
  const detalles: Aviso['detalles'] = [];
  let sinNombre = 0;
  for (const p of productos) {
    if (p.status === 'agregado') continue;
    const nombre = nombreDe(p);
    if (!nombre) sinNombre++;
    else if (p.status === 'cantidad_ajustada' && p.reason === 'maximo_por_producto')
      detalles.push({ texto: `${nombre}: quedaron ${p.quantity ?? 0}, el máximo por producto.` });
    else if (p.status === 'cantidad_ajustada')
      detalles.push({ texto: `${nombre}: ${p.quantity === 1 ? 'quedó 1' : `quedaron ${p.quantity ?? 0}`} de ${p.requested ?? 0}.` });
    else if (p.status === 'sin_stock') detalles.push({ texto: `${nombre}: sin stock por ahora.` });
    else if (p.status === 'gift_card')
      detalles.push({
        texto: `${nombre}: elegila desde su página, con los datos de quien la recibe.`,
        ...(p.slug ? { href: ROUTES.product(p.slug) } : {}),
      });
    else detalles.push({ texto: `${nombre}: ya no está disponible.` });
  }
  if (sinNombre) detalles.push({ texto: sinNombre === 1 ? 'Un producto ya no está disponible.' : `${sinNombre} productos ya no están disponibles.` });
  if (sobraron) detalles.push({ texto: 'El link traía más productos de los que se pueden agregar juntos.' });
  if (!detalles.length) return null;
  return {
    titulo: productos.some(entro) ? 'Algunos productos no están como los pedías' : 'No pudimos agregar los productos',
    detalles,
  };
}

/**
 * Los avisos que no son de un producto, por el código de la API. null = no es
 * un problema del link (una credencial, un bloqueo): se puede reintentar.
 */
export function avisoDelError(codigo: unknown): Aviso | null {
  if (codigo === 'pedido_ya_pagado')
    return { titulo: 'Ese pedido ya está pago', detalles: [{ texto: 'No agregamos sus productos, para que no lo pagues dos veces.' }] };
  if (codigo !== 'link_invalido' && codigo !== 'pedido_inexistente') return null;
  return { titulo: 'El link venció o está incompleto', detalles: [{ texto: 'Podés buscar los productos en la tienda y agregarlos desde ahí.' }] };
}
