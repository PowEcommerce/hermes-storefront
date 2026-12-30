// Cuándo arranca cada efecto de «Armá tu bloque». Los efectos son CSS
// (Canvas.module.css) y corren solos; acá sólo se decide que los que están fuera
// de la pantalla esperen (`data-afuera`) hasta que se llega a ellos, y que lo que
// se mueve sin parar descanse mientras no se ve.
//
// Un solo IntersectionObserver para todos los bloques de la página. Sin él, o si
// la persona pidió menos movimiento, no se toca nada: el contenido se ve.

const DE_ENTRADA = new Set(['rise', 'side', 'focus']);
/** Cuánto de la pieza tiene que verse para que entre. */
const A_LA_VISTA = 0.15;

let observador: IntersectionObserver | null = null;

function alCruzar(cruces: IntersectionObserverEntry[]) {
  for (const { target, isIntersecting, intersectionRatio } of cruces) {
    const deEntrada = DE_ENTRADA.has(target.getAttribute('data-efecto') ?? '');
    if (!isIntersecting) {
      // El primer aviso llega al empezar a mirar: lo que no se ve, espera.
      target.setAttribute('data-afuera', '');
    } else if (!deEntrada) {
      target.removeAttribute('data-afuera');
    } else if (!target.hasAttribute('data-afuera') || intersectionRatio >= A_LA_VISTA) {
      // Lo que ya se veía al cargar entró solo. Cada pieza entra una vez.
      target.removeAttribute('data-afuera');
      observador?.unobserve(target);
    }
  }
}

/**
 * Frena o sigue lo que se mueve solo en un bloque. La marca (`data-quieto`) es lo
 * que miran el CSS y los videos que todavía no se acercaron a la pantalla
 * (LazyVideo): no arrancan si el bloque está frenado.
 */
export function frenar(bloque: Element, quieto: boolean): void {
  bloque.toggleAttribute('data-quieto', quieto);
  for (const video of bloque.querySelectorAll('video')) {
    if (quieto) video.pause();
    else if (video.querySelector('source')) video.play().catch(() => {});
  }
}

/** Empieza a mirar las piezas con efecto de `raiz`. Devuelve con qué dejar de hacerlo. */
export function vigilarEfectos(raiz: Element | null): () => void {
  if (!raiz || typeof IntersectionObserver !== 'function') return () => {};
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const piezas = [...raiz.querySelectorAll('[data-efecto]')];
  if (piezas.length === 0) return () => {};
  observador ??= new IntersectionObserver(alCruzar, { threshold: [0, A_LA_VISTA] });
  for (const pieza of piezas) observador.observe(pieza);
  return () => {
    for (const pieza of piezas) {
      observador?.unobserve(pieza);
      pieza.removeAttribute('data-afuera');
    }
  };
}
