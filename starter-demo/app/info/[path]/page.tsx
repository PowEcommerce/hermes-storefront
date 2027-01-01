// Páginas estáticas del backoffice (envíos, cambios, términos…) en
// /info/<path>, con el HTML de la marca SANITIZADO en el servidor.
// Cacheadas con los tags `static_contents` / `static-content-<path>`: se guarda la
// página entera, por eso no lee `searchParams`.
import type { Metadata } from 'next';
import { hermes } from '@/lib/hermes';
import { rutaDeEstatica } from '@/lib/estaticas';
import { linkOptions } from '@/lib/links';
import { noEncontrada, probarEnMinusculas } from '@/lib/no-encontrada';
import { sanitizarHtml } from '@/lib/sanitize';
import { metadatos, textoPlano } from '@/lib/seo';
import { slugDe } from '@/lib/urls';

/** Lo que tarda, como mucho, en verse un cambio si se pierde la purga. */
export const revalidate = 300;

/** Ninguna se arma en el build. Sin esta función, la página sería dinámica. */
export const generateStaticParams = () => [];

/** null = no existe (404); un 5xx se tira para no cachear un "no existe" falso. */
const estatica = (path: string) => hermes.content.staticContent(path);

export async function generateMetadata({ params }: PageProps<'/info/[path]'>): Promise<Metadata> {
  const path = slugDe((await params).path);
  const p = await estatica(path).catch(() => null);
  if (!p) return { title: path };
  return metadatos({
    ruta: rutaDeEstatica(p.path || path),
    titulo: p.title || path,
    descripcion: p.description || textoPlano(p.html_content),
  });
}

export default async function EstaticaPage({ params }: PageProps<'/info/[path]'>) {
  const path = slugDe((await params).path);
  const p = await estatica(path);
  if (!p) {
    await probarEnMinusculas(path, async (x) => Boolean(await estatica(x)), rutaDeEstatica);
    return noEncontrada(rutaDeEstatica(path));
  }
  const html = sanitizarHtml(p.html_content, linkOptions());
  return (
    <article className="ui-pagina">
      <div className="mx-auto max-w-3xl">
        <h1 className="ui-t-titulo mb-6">{p.title}</h1>
        {/* HTML que carga la marca en su backoffice, ya sanitizado (lib/sanitize.ts) */}
        <div className="prose-html ui-t-cuerpo" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </article>
  );
}
