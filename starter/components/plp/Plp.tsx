// PLP: listado de una categoría con filtros (las facetas de `catalog.filters`),
// orden y paginación, todo en la URL. La usan /categorias/<slug> y
// /categorias/<slug>/pagina/<n>. Los datos salen con los tags `products` y
// `category-<slug>`, que se purgan con storefront/revalidate.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { gtmViewItemListFrom } from '@hermesecommerce/storefront/gtm';
import { hermes } from '@/lib/hermes';
import { categoryProductsForBlocks, getBloquesDeCategoria, productsForBlocks } from '@/lib/content';
import { cardFromListado, elegidos, facetasDe, paginas, queryDeLaUrl, RESERVADOS } from '@/lib/catalog';
import { migasDeCategoria } from '@/lib/categorias';
import { esNoEncontrado } from '@/lib/errors';
import { SIZES } from '@/lib/fotos';
import { franjaVacia, todosLosBloques, type Franja } from '@/lib/franja';
import { getMedicion } from '@/lib/gtm';
import { listadoJsonLd, migasJsonLd, preguntasJsonLd } from '@/lib/jsonld';
import { ROUTES, linkOptions } from '@/lib/links';
import { irASlugReal, noEncontrada } from '@/lib/no-encontrada';
import { esDeMedicion } from '@/lib/redirecciones';
import { sanitizarHtml } from '@/lib/sanitize';
import { metadatos, origenCanonico, textoPlano } from '@/lib/seo';
import { rutaDePagina } from '@/lib/urls';
import { Breadcrumb } from '@/components/Breadcrumb';
import { JsonLd } from '@/components/JsonLd';
import { Filters } from '@/components/Filters';
import { MedirListado } from '@/components/Medir';
import { Pagination } from '@/components/Pagination';
import { ProductGrid } from '@/components/ProductCard';
import { PageBlocks } from '@/components/blocks/PageBlocks';

type SP = Record<string, string | string[] | undefined>;

export async function metadatosDeCategoria(slug: string, pagina: number, sp: SP): Promise<Metadata> {
  const [filtros, listado] = await Promise.all([
    hermes.catalog.filters({ category_name: slug }).catch(() => null),
    hermes.catalog.products({ category: slug, page_number: pagina }).catch(() => null),
  ]);
  const claves = facetasDe(filtros).map((f) => f.key);
  const conFiltros = claves.some((k) => elegidos(sp, k).length > 0) || typeof sp.orden === 'string';
  const c = listado?.category;
  if (!listado || !c) return { title: slug };
  const titulo = c.meta_title || c.name || slug;
  return metadatos({
    // Con filtros u orden, la canónica es la categoría limpia; si no, cada página es la suya.
    ruta: rutaDePagina(ROUTES.category(c.slug || slug), conFiltros ? 1 : pagina),
    titulo: pagina > 1 ? `${titulo} - Página ${pagina}` : titulo,
    descripcion: c.meta_description || textoPlano(c.seo_text),
    imagen: listado.items[0]?.image_url,
    // Vacía (fuera de temporada): sigue en pie para los links y las
    // redirecciones, pero no se indexa hasta que vuelva a tener productos.
    noindex: listado.total === 0,
  });
}

/** `borrador`: sólo la vista previa del editor, en lugar de los bloques publicados. */
export async function Plp({ slug, pagina, searchParams: sp, borrador }: { slug: string; pagina: number; searchParams: SP; borrador?: Franja }) {
  const base = ROUTES.category(slug);
  // Van sólo en la primera página, y en paralelo con el listado: nunca tiran.
  const conBloques = Promise.resolve(borrador ?? (pagina === 1 ? getBloquesDeCategoria(slug) : franjaVacia())).then(async (franja) => {
    const todos = todosLosBloques(franja);
    const [products, productsByCategory] = await Promise.all([productsForBlocks(todos), categoryProductsForBlocks(todos)]);
    return { franja, products, productsByCategory };
  });
  const pedirListado = (claves: string[], category = slug) =>
    hermes.catalog.products({ ...queryDeLaUrl(sp, claves), page_number: pagina, category });
  // Sin filtros en la URL, los dos a la vez; con alguno, hay que saber antes cuáles son filtros.
  const directo = Object.keys(sp).every((k) => RESERVADOS.has(k) || esDeMedicion(k)) ? pedirListado([]) : null;
  directo?.catch(() => undefined);

  let facetas: ReturnType<typeof facetasDe>;
  let listado;
  try {
    const filtros = await hermes.catalog.filters({ category_name: slug }).catch((e: unknown) => {
      // Sin saber cuáles son filtros se mostraría todo, como si no hubiera elegido nada: es un error.
      if (!directo) throw e;
      return null;
    });
    facetas = facetasDe(filtros);
    listado = await (directo ?? pedirListado(facetas.map((f) => f.key)));
  } catch (e) {
    if (!esNoEncontrado(e)) throw e;
    // Un link con un espacio de más: la misma categoría, si existe.
    const recortado = slug.trim();
    if (recortado && recortado !== slug) {
      const otro = await pedirListado([], recortado).catch((x: unknown) => {
        if (esNoEncontrado(x)) return null;
        throw x;
      });
      await irASlugReal(slug, otro?.category?.slug, (s) => rutaDePagina(ROUTES.category(s), pagina), sp);
    }
    return noEncontrada(base, sp);
  }
  if (!borrador) await irASlugReal(slug, listado.category?.slug, (s) => rutaDePagina(ROUTES.category(s), pagina), sp);
  const total = paginas(listado.total, listado.items_per_page);
  if (pagina > total) notFound();

  const c = listado.category;
  const nombre = c?.name ?? slug;
  const hayFiltros = facetas.some((f) => elegidos(sp, f.key).length > 0);
  // El texto y las preguntas van sólo en la categoría limpia: repetidos en
  // cada página serían contenido duplicado.
  const principal = pagina === 1 && !hayFiltros;
  const migas = await migasDeCategoria(slug, nombre);
  const origen = origenCanonico();
  const texto = principal && c?.show_seo_text ? sanitizarHtml(c.seo_text, linkOptions()) : '';
  const faqs = principal
    ? (c?.faqs ?? []).flatMap((f) => {
        const respuesta = sanitizarHtml(f.answer, linkOptions());
        return f.question?.trim() && respuesta ? [{ pregunta: f.question.trim(), respuesta }] : [];
      })
    : [];
  const productos = listado.items.map(cardFromListado);
  const { franja, ...deLosBloques } = await conBloques;

  // Google Tag Manager: `view_item_list`, con la posición de cada producto en la lista completa.
  const medir = await getMedicion();
  const evento =
    medir &&
    gtmViewItemListFrom(listado.items, {
      ...medir,
      list: { id: slug, name: listado.category?.name ?? slug },
      startIndex: (pagina - 1) * listado.items_per_page,
    });

  return (
    <div>
      <JsonLd datos={migasJsonLd(migas, origen, base)} />
      <JsonLd datos={listadoJsonLd(productos, origen, (pagina - 1) * listado.items_per_page)} />
      <JsonLd datos={preguntasJsonLd(faqs.map((f) => ({ question: f.pregunta, answer: f.respuesta })))} />
      <header className="mb-8 space-y-2">
        <Breadcrumb items={migas} />
        <h1 className="text-3xl font-semibold">{nombre}</h1>
        {c?.meta_description && <p className="max-w-2xl text-sm text-muted-fg">{c.meta_description}</p>}
        <p className="text-sm text-muted-fg">
          {listado.total} {listado.total === 1 ? 'producto' : 'productos'}
        </p>
      </header>
      {franja.arriba.blocks.length > 0 && (
        <div className="mb-10">
          <PageBlocks page={franja.arriba} {...deLosBloques} />
        </div>
      )}
      <div className="grid gap-10 md:grid-cols-[240px_1fr]">
        <aside>
          <Filters base={base} facetas={facetas} searchParams={sp} />
        </aside>
        <section aria-label="Productos">
          <MedirListado evento={evento}>
            <ProductGrid products={productos} sizes={SIZES.grillaConFiltros} />
          </MedirListado>
          <Pagination base={base} searchParams={sp} page={pagina} pages={total} enLaRuta />
        </section>
      </div>
      {franja.abajo.blocks.length > 0 && (
        <div className="mt-14">
          <PageBlocks page={franja.abajo} {...deLosBloques} />
        </div>
      )}
      {/* HTML que carga la marca en su backoffice, ya sanitizado (lib/sanitize.ts) */}
      {texto && <section className="prose-html mt-14 max-w-3xl text-sm" dangerouslySetInnerHTML={{ __html: texto }} />}
      {faqs.length > 0 && (
        <section className="mt-14 max-w-3xl" aria-labelledby="preguntas">
          <h2 id="preguntas" className="mb-4 text-2xl font-semibold">
            Preguntas frecuentes
          </h2>
          <div className="divide-y divide-border border-y border-border text-sm">
            {faqs.map((f) => (
              <details key={f.pregunta} className="py-3">
                <summary className="cursor-pointer font-medium">{f.pregunta}</summary>
                <div className="prose-html mt-2 text-muted-fg" dangerouslySetInnerHTML={{ __html: f.respuesta }} />
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
