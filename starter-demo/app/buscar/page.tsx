// Búsqueda: /buscar?q=remera&page=2.
//
// - Con la app `buscador-inteligente` prendida: el buscador nuevo
//   (`catalog.search`: sinónimos, corrección de tipeos, reglas del backoffice).
//   Si una regla redirige el término, se respeta. Se mide la búsqueda y los
//   clics (components/MedirBusqueda.tsx).
// - Sin la app (o apagada): la búsqueda del listado (`catalog.products({ q })`).
import type { Metadata } from 'next';
import { redirect, unstable_rethrow } from 'next/navigation';
import { GTM_SEARCH_LIST, gtmSearchFrom, gtmViewItemListFrom, type GtmProduct } from '@hermesecommerce/storefront/gtm';
import { hermes } from '@/lib/hermes';
import { cardFromBuscador, cardFromListado, paginas, type ProductCardData } from '@/lib/catalog';
import { mensajeDeError } from '@/lib/errors';
import { getMedicion } from '@/lib/gtm';
import { Pagination } from '@/components/Pagination';
import { ProductGrid } from '@/components/ProductCard';
import { MedirListado, MedirTermino } from '@/components/Medir';
import { MedirBusqueda } from '@/components/MedirBusqueda';

export async function generateMetadata({ searchParams }: PageProps<'/buscar'>): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: typeof q === 'string' && q ? `Resultados para “${q}”` : 'Buscar', robots: { index: false } };
}

const terminoDe = (sp: SP) => (typeof sp.q === 'string' ? sp.q.trim().slice(0, 100) : '');

export default async function BuscarPage({ searchParams }: PageProps<'/buscar'>) {
  const sp = await searchParams;
  const resultados = await resultadosDe(sp);
  // Si una regla del backoffice redirige el término, no se llega acá: no hay resultados que medir.
  return (
    <>
      <MedirTermino evento={(await getMedicion()) && gtmSearchFrom(terminoDe(sp))} />
      {resultados}
    </>
  );
}

async function resultadosDe(sp: SP) {
  const q = terminoDe(sp);
  const page = Math.max(1, Number(sp.page) || 1);

  if (!q)
    return (
      <form action="/buscar" className="ui-pagina mx-auto max-w-xl space-y-4 py-16">
        <h1 className="ui-t-titulo">Buscar</h1>
        <input name="q" type="search" className="input" placeholder="¿Qué estás buscando?" autoFocus />
      </form>
    );

  const inteligente = await hermes.catalog.searchEnabled();
  try {
    return inteligente ? await conBuscadorInteligente(q, page, sp) : await conElListado(q, page, sp);
  } catch (e) {
    unstable_rethrow(e); // el redirect() de una regla del backoffice tira a propósito: que siga
    return (
      <div className="ui-pagina">
        <p className="text-danger">{mensajeDeError(e, 'No pudimos buscar. Probá de nuevo.')}</p>
      </div>
    );
  }
}

type SP = Awaited<PageProps<'/buscar'>['searchParams']>;

/** `view_item_list` de los resultados (Google Tag Manager), o null sin contenedor. */
async function medirResultados(productos: readonly GtmProduct[], startIndex: number) {
  const medir = await getMedicion();
  return medir && gtmViewItemListFrom(productos, { ...medir, list: GTM_SEARCH_LIST, startIndex });
}

async function conBuscadorInteligente(q: string, page: number, sp: SP) {
  const resultado = await hermes.catalog.search(q, { page_number: page });
  if (resultado.redirect) redirect(resultado.redirect);

  // El tamaño de página lo decide la marca: lo sacamos de la página 1 (cacheada).
  const porPagina =
    page === 1 ? resultado.items.length : (await hermes.catalog.search(q, { page_number: 1 }).catch(() => resultado)).items.length;
  const desde = (page - 1) * porPagina;
  const productos: ProductCardData[] = [];
  const medidos: { slug: string; pg_id: number; position: number }[] = [];
  resultado.items.forEach((item, i) => {
    const card = cardFromBuscador(item);
    if (!card) return;
    productos.push(card);
    if (typeof item.pg_id === 'number') medidos.push({ slug: card.slug, pg_id: item.pg_id, position: desde + i + 1 });
  });

  return (
    <Resultados q={q} total={resultado.total} corregido={resultado.corrected_query}>
      <MedirBusqueda termino={q} total={resultado.total} attributionToken={resultado.attribution_token} productos={medidos}>
        <MedirListado evento={await medirResultados(resultado.items, desde)}>
          <ProductGrid products={productos} />
        </MedirListado>
      </MedirBusqueda>
      <Pagination base="/buscar" searchParams={sp} page={page} pages={paginas(resultado.total, porPagina)} />
    </Resultados>
  );
}

async function conElListado(q: string, page: number, sp: SP) {
  const listado = await hermes.catalog.products({ q, page_number: page });
  return (
    <Resultados q={q} total={listado.total} corregido={null}>
      <MedirListado evento={await medirResultados(listado.items, (page - 1) * listado.items_per_page)}>
        <ProductGrid products={listado.items.map(cardFromListado)} />
      </MedirListado>
      <Pagination base="/buscar" searchParams={sp} page={page} pages={paginas(listado.total, listado.items_per_page)} />
    </Resultados>
  );
}

function Resultados({
  q,
  total,
  corregido,
  children,
}: {
  q: string;
  total: number;
  corregido: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="ui-pagina">
      <h1 className="ui-t-titulo mb-1">Resultados para “{q}”</h1>
      <p className="ui-t-cuerpo mb-8 border-b border-border pb-4 text-muted-fg">
        {total} {total === 1 ? 'producto' : 'productos'}
        {corregido && <> · Mostrando resultados para “{corregido}”</>}
      </p>
      {children}
    </div>
  );
}
