import { textoDeRobots } from '@/lib/robots';
import { origenCanonico, origenDelSitemap } from '@/lib/seo';

// Por pedido: el dominio sale de la configuración del server, no del build.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return new Response(textoDeRobots(origenDelSitemap(req), origenCanonico() !== null), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
