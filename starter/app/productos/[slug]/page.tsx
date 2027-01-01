// PDP: fotos, precio, color (links ?color=<option_id>, server-side), talle con
// stock y "Agregar al carrito" (client component + Server Action). Reseñas si
// la marca tiene la app prendida (settings/integrations).
import type { Metadata } from 'next';
import Link from 'next/link';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import { gtmViewItemFrom } from '@hermesecommerce/storefront/gtm';
import { hermes } from '@/lib/hermes';
import { esNoEncontrado } from '@/lib/errors';
import { SIZES } from '@/lib/fotos';
import { getMedicion } from '@/lib/gtm';
import { AddToCart, type Talle as TalleUI } from '@/components/AddToCart';
import { GoPersonalProducto } from '@/components/GoPersonal';
import { MedirVista } from '@/components/Medir';
import { precioDe, precioSinTalle, precioVisible, type Precio } from '@/lib/precios';
import { getBrand } from '@/lib/brand';
import { migasDeProducto } from '@/lib/categorias';
import { migasJsonLd, productoJsonLd } from '@/lib/jsonld';
import { ROUTES, linkOptions } from '@/lib/links';
import { noEncontrada, probarEnMinusculas } from '@/lib/no-encontrada';
import { conRenglonesPropios, sanitizarHtml } from '@/lib/sanitize';
import { metadatos, origenCanonico, textoPlano } from '@/lib/seo';
import { Breadcrumb } from '@/components/Breadcrumb';
import { JsonLd } from '@/components/JsonLd';
import { Reviews, getResenas } from '@/components/Reviews';
import { solapasDe } from '@/lib/solapas';
import { slugDe } from '@/lib/urls';

/** null = no existe; cualquier otra falla se tira. */
const buscar = (slug: string) =>
  hermes.catalog.product(slug).catch((e: unknown) => {
    if (esNoEncontrado(e)) return null;
    throw e;
  });

async function producto(slug: string, sp: Awaited<PageProps<'/productos/[slug]'>['searchParams']>) {
  const p = await buscar(slug);
  if (p) return p;
  await probarEnMinusculas(slug, async (s) => Boolean(await buscar(s)), ROUTES.product, sp);
  return noEncontrada(ROUTES.product(slug), sp);
}

export async function generateMetadata({ params }: PageProps<'/productos/[slug]'>): Promise<Metadata> {
  const slug = slugDe((await params).slug);
  // El 404 lo resuelve la página (así se renderiza app/not-found en el server).
  const p = await hermes.catalog.product(slug).catch(() => null);
  if (!p) return { title: slug };
  return metadatos({
    ruta: ROUTES.product(p.slug || slug),
    titulo: p.meta_title || p.title || slug,
    descripcion: p.meta_description || textoPlano(p.brief_description || p.description),
    imagen: p.pictures?.[0],
  });
}

const numero = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/** Un talle con su precio numérico (en el server; al client va formateado). */
type Talle = Omit<TalleUI, 'precio'> & { precio: Precio | null };

const precioVisibleDe = (p: Precio | null) => (p ? precioVisible(p) : null);

export default async function ProductoPage({ params, searchParams }: PageProps<'/productos/[slug]'>) {
  const pedido = slugDe((await params).slug);
  const sp = await searchParams;
  const p = await producto(pedido, sp);
  const slug = p.slug || pedido;
  const id = p.id ?? slug;

  // Color: la propiedad principal. El elegido viene en ?color=<option_id>.
  const colores = p.main_property?.type === 'Color' ? p.main_property.available_options : [];
  const elegido = Number(sp.color);
  const colorId = colores.some((c) => c.id === elegido) ? elegido : (p.main_property?.option_id ?? null);

  // Con color: change_variant trae fotos, precio y los talles (con su variante y stock) de ese color.
  const delColor =
    colorId && colores.length ? await hermes.catalog.changeVariant(id, [colorId]).catch(() => null) : null;

  // Cada talle con SU precio: la oferta puede ser de una sola variante (la S
  // en oferta y M/L/XL a precio de lista), así que el precio de nivel
  // superior de change_variant (= la primera variante del color) no sirve
  // para todo el color. update_variant(color + talle) da el de cada una: van
  // en paralelo y cacheadas con los tags del adaptador (product-<slug>…).
  let talles: Talle[];
  if (delColor?.size_variants?.length) {
    const fallback = precioDe(delColor);
    talles = await Promise.all(
      delColor.size_variants.map(async (t): Promise<Talle> => {
        const v =
          colorId && t.option_id
            ? await hermes.catalog.updateVariant(id, [colorId, t.option_id]).catch(() => null)
            : null;
        const precio = v?.validVariant && v.variant_id === t.variant_id ? precioDe(v) : null;
        return { variantId: t.variant_id, label: t.description, stock: t.stock, precio: precio ?? fallback };
      }),
    );
  } else {
    // Sin color: el talle (si hay) se resuelve con update_variant opción por opción.
    const choice = p.choices?.find((c) => c.available_options.length > 1 && c.property_id !== p.main_property?.id);
    if (choice) {
      const resueltos = await Promise.all(
        choice.available_options.map(async (o): Promise<Talle | null> => {
          const v = await hermes.catalog.updateVariant(id, [o.id]).catch(() => null);
          return v?.validVariant
            ? { variantId: v.variant_id, label: o.description ?? '', stock: numero(v.stock), precio: precioDe(v) }
            : null;
        }),
      );
      talles = resueltos.filter((t): t is Talle => t !== null);
    } else {
      talles = p.variant
        ? [{ variantId: p.variant.id, label: null, stock: numero(p.variant.stock), precio: precioDe(p.variant) }]
        : [];
    }
  }

  // Precios ya formateados en el server (el client sólo elige cuál mostrar).
  const tallesConPrecio: TalleUI[] = talles.map((t) => ({
    ...t,
    precio: t.precio ? precioVisible(t.precio) : null,
    centavos: t.precio ? Math.round(t.precio.actual * 100) : null,
  }));
  const precioInicial = precioSinTalle(talles) ?? precioVisibleDe(precioDe(delColor ?? p.variant));
  const fotos = (delColor?.pictures?.length ? delColor.pictures : p.pictures) ?? [];
  const sinStock = p.disable_submit === true || talles.every((t) => t.stock <= 0);
  // HTML del backoffice: sanitizado en el server (lib/solapas.ts → lib/sanitize.ts).
  const solapas = solapasDe(p.solapas);

  const base = precioDe(delColor ?? p.variant);
  const titulo = p.title ?? slug;
  const descripcion = sanitizarHtml(p.description, linkOptions());

  // Datos estructurados: lo mismo que se ve en la ficha.
  const ruta = ROUTES.product(slug);
  const origen = origenCanonico();
  const [migas, resenas, brand] = await Promise.all([
    migasDeProducto(p.categories ?? [], { label: titulo, href: ruta }),
    getResenas(slug),
    getBrand(),
  ]);
  const conStock = talles.filter((t) => t.stock > 0);
  const precios = (conStock.length ? conStock : talles).flatMap((t) => (t.precio ? [t.precio.actual] : []));

  // La categoría más específica de la miga, sin el inicio, el producto ni «Ver todo».
  const categoria = migas
    .slice(1, -1)
    .map((m) => m.label)
    .findLast((l) => !/^ver todos?$/i.test(l.trim()));
  // Google Tag Manager: `view_item`, uno por color que se muestra.
  const medir = await getMedicion();
  const otroColor = colorId !== (p.main_property?.option_id ?? null) ? delColor : null;
  const vista =
    medir &&
    gtmViewItemFrom(p, { ...medir, category: categoria, variant: otroColor, optionId: otroColor ? colorId : null });

  return (
    <div className="space-y-16">
      <JsonLd datos={migasJsonLd(migas, origen, ruta)} />
      <JsonLd
        datos={productoJsonLd({
          titulo,
          descripcion: textoPlano(p.description || p.brief_description || p.meta_description, 5000),
          sku: p.variant?.sku,
          imagenes: fotos,
          marca: brand.name,
          url: origen ? origen + ruta : null,
          precio: precios.length ? Math.min(...precios) : (base?.actual ?? null),
          disponibilidad: sinStock ? 'OutOfStock' : p.pre_order ? 'PreOrder' : 'InStock',
          rating: resenas?.rating,
        })}
      />
      {p.id != null && <GoPersonalProducto productId={p.id} />}
      <MedirVista evento={vista} />
      <div className="grid gap-10 md:grid-cols-2">
        <div className="grid grid-cols-2 gap-2">
          {fotos.length === 0 && <div className="col-span-2 aspect-[3/4] rounded-brand bg-muted" />}
          {fotos.map((src, i) => (
            <img
              key={src}
              {...(i === 0 ? fotoProps(src, 'ficha', SIZES.ficha) : fotoProps(src, 'tarjeta', SIZES.fichaDeADos))}
              alt={i === 0 ? titulo : ''}
              className={`w-full rounded-brand bg-muted object-cover ${i === 0 ? 'col-span-2 aspect-[3/4]' : 'aspect-[3/4]'}`}
              loading={i === 0 ? 'eager' : 'lazy'}
            />
          ))}
        </div>

        <div className="space-y-6">
          <Breadcrumb items={migas} />
          <h1 className="text-3xl font-semibold">{titulo}</h1>
          <AddToCart
            key={colorId ?? 'unico'}
            slug={slug}
            productId={p.id}
            talles={tallesConPrecio}
            sinStock={sinStock}
            precioSinTalle={precioInicial}
          >
            {colores.length > 0 && (
              <div>
                <p className="mb-2 text-sm">
                  Color: <strong>{colores.find((c) => c.id === colorId)?.description}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  {colores.map((c) => (
                    <Link
                      key={c.id}
                      href={`${ROUTES.product(slug)}?color=${c.id}`}
                      scroll={false}
                      aria-label={c.description ?? ''}
                      aria-current={c.id === colorId ? 'true' : undefined}
                      title={c.description ?? ''}
                      className={`h-9 w-9 rounded-full border-2 ${c.id === colorId ? 'border-fg' : 'border-border'} ${c.stock <= 0 ? 'opacity-40' : ''}`}
                      style={{ background: c.hexa ?? undefined }}
                    />
                  ))}
                </div>
              </div>
            )}
          </AddToCart>

          {/* HTML que carga la marca en su backoffice, ya sanitizado (lib/sanitize.ts) */}
          {descripcion && (
            <div
              className={`prose-html text-sm leading-relaxed ${conRenglonesPropios(descripcion) ? '' : 'whitespace-pre-line'}`}
              dangerouslySetInnerHTML={{ __html: descripcion }}
            />
          )}

          {solapas.length > 0 && (
            <div className="divide-y divide-border border-y border-border text-sm">
              {solapas.map((s) => (
                <details key={s.position} className="py-3">
                  <summary className="cursor-pointer font-medium">{s.title}</summary>
                  {/* HTML que carga la marca en su backoffice, ya sanitizado (solapasDe) */}
                  <div className="prose-html mt-2 text-muted-fg" dangerouslySetInnerHTML={{ __html: s.html }} />
                </details>
              ))}
            </div>
          )}
        </div>
      </div>

      <Reviews slug={slug} />
    </div>
  );
}
