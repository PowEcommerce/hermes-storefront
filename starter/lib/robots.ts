/**
 * robots.txt de la tienda. Un solo grupo para todos los buscadores: no se
 * bloquea a los de IA (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot,
 * Google-Extended). Las rutas van SIN barra final: cubren `/x` y `/x/...`.
 *
 * No agregues `Disallow: /` para la dirección provisoria: el hosting ya le
 * pone `X-Robots-Tag: noindex`, que se va solo con el dominio propio.
 */
const BLOQUEADAS = [
  '/admin',
  '/checkout',
  '/carrito',
  '/cuenta',
  '/usuario',
  '/users',
  '/login',
  '/buscar',
  '/search',
  '/home/preview',
  '/categoria/preview',
  '/api/',
  '/rails-api/',
];

/** `conDominio: false` lo deja escrito en el archivo: es donde primero mira una auditoría. */
export const textoDeRobots = (origen: string, conDominio = true) =>
  [...(conDominio ? [] : ['# Falta configurar CANONICAL_HOST (el dominio definitivo): las páginas salen sin canonical.']), 'User-agent: *', ...BLOQUEADAS.map((r) => `Disallow: ${r}`), '', `Sitemap: ${origen}/sitemap.xml`, ''].join('\n');
