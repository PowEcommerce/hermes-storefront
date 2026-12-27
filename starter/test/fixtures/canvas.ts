// Datos de ejemplo de «Armá tu bloque» (`PageBlock::Canvas`), con la forma en
// que los manda `content.home()` / `content.landing()`.
import { normalizePageBlocks, type PageSection, type SkuProduct } from '@hermesecommerce/storefront';

export const CDN = 'https://cdn.ejemplo.test';

const base = { align: 'left', valign: 'top', effect: 'none', delay: 0, mobile: { hidden: false, order: null, align: null } };
export const titulo = { ...base, id: 't', type: 'title', x: 1, y: 1, w: 7, h: 3, text: 'Llegó el invierno', size: 'xl', level: 2, color: null };
export const parrafo = { ...base, id: 'x', type: 'text', x: 1, y: 4, w: 5, h: 1, text: 'Abrigos, buzos\ny botas.', size: 'm', color: '#334455' };
export const boton = {
  ...base,
  id: 'b',
  type: 'button',
  x: 1,
  y: 5,
  w: 3,
  h: 1,
  label: 'Ver camperas',
  href: '/categorias/camperas',
  new_tab: false,
  style: 'primary',
  background_color: null,
  text_color: null,
  border_color: null,
};
export const foto = {
  ...base,
  id: 'f',
  type: 'media',
  x: 8,
  y: 1,
  w: 5,
  h: 6,
  image: `${CDN}/campana.jpg`,
  image_mobile: null,
  video: null,
  video_mobile: null,
  alt: 'Campera roja',
  href: null,
  fit: 'cover',
  ratio_mobile: 'auto',
};
export const productos = { ...base, id: 'p', type: 'products', x: 1, y: 3, w: 12, h: 4, source: 'skus', skus: ['A', 'B'], limit: 6, columns: 4 };
export const deCategoria = { ...productos, id: 'q', source: 'category', skus: [], category_id: 4, category_slug: 'abrigos', limit: 8 };
export const cuenta = { ...base, id: 'c', type: 'countdown', x: 1, y: 1, w: 6, h: 2, ends_at: '2099-01-01T00:00:00Z', text_after: 'Ya terminó', color: null };

/** El `canvas` de un bloque con un slide por cada lista de piezas. */
export const canvas = (slides: unknown[][], cambios: Record<string, unknown> = {}) => ({
  version: 1,
  rows: 6,
  min_height: 480,
  min_height_mobile: 0,
  carousel: { autoplay: 0, arrows: true, dots: true, transition: 'slide' },
  slides: slides.map((pieces, i) => ({ id: `s${i}`, background: null, pieces })),
  ...cambios,
});

/** El bloque como viene en la respuesta. */
export const bloque = (canvas: unknown, cambios: Record<string, unknown> = {}) => ({
  id: 77,
  type: 'PageBlock::Canvas',
  name: null,
  position: 1,
  width: 100,
  active: true,
  classes: null,
  bootstrap_class: { xs: 'col-xs-12', md: 'col-md-12' },
  canvas,
  ancla: null,
  style: null,
  ...cambios,
});

/** Una página normalizada, con una sección por bloque. */
export const pagina = (...bloques: unknown[]) =>
  normalizePageBlocks(bloques.map((b, i) => ({ section_index: i, blocks: [b] })) as unknown as PageSection[]);

/** Un record de `catalog.bySkus`. */
export const porSku = (sku: string, cambios: Record<string, unknown> = {}) =>
  ({
    pg_id: sku.charCodeAt(0),
    variant_id: sku.charCodeAt(0),
    slug: `producto-${sku.toLowerCase()}`,
    title: `Producto ${sku}`,
    image_url: `${CDN}/${sku}.jpg`,
    total_stock: 5,
    variant: { sku, grouped_skus: [`${sku}-2`], non_formatted_price: 10000, has_special_price: false },
    ...cambios,
  }) as unknown as SkuProduct;
