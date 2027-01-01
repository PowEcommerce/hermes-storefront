// Un slide de «Armá tu bloque»: el fondo y las piezas, cada una en su lugar de la
// grilla. Lo dibuja el servidor; la hoja de estilos (que lee estos `data-*`) la
// trae Caja.tsx.
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { resolveHref, type BlockSpan } from '@hermesecommerce/storefront';
import { fotoProps, fotoSrc, fotoSrcSet } from '@hermesecommerce/storefront/fotos';
import {
  haciaDondeCrece,
  primeraFoto,
  textoQueCorre,
  videoSoloEn,
  type Canvas,
  type FondoDeSlide,
  type Medio,
  type Pieza,
  type Slide as DatosDelSlide,
} from '@/lib/canvas';
import { sizesDeBloque } from '@/lib/fotos';
import { linkOptions } from '@/lib/links';
import { LazyVideo } from '../LazyVideo';
import { CuentaRegresiva } from './alPedido';

const PROPORCION_CELULAR = { auto: null, portrait: '4 / 5', square: '1', landscape: '3 / 2' } as const;

/** Lo que mide a ojo una letra de cada tamaño: para la velocidad del texto que corre. */
const PX_POR_LETRA = { xl: 26, l: 19, m: 13, s: 10 } as const;

/** Variables de CSS, sin las que no tienen valor. */
const variables = (v: Record<string, string | number | null | undefined>) =>
  Object.fromEntries(Object.entries(v).filter(([, valor]) => valor != null)) as CSSProperties;

export function Slide({
  slide,
  canvas,
  span,
  indice,
  prioridad,
  productos,
}: {
  slide: DatosDelSlide;
  canvas: Canvas;
  /** El ancho del bloque en la grilla de la página. */
  span: BlockSpan;
  indice: number;
  /** Es lo primero de la página: su primera foto carga ya. */
  prioridad: boolean;
  /** Las tarjetas de una pieza de productos. */
  productos: (pieza: Pieza) => ReactNode;
}) {
  const primera = prioridad ? primeraFoto(slide) : undefined;
  const { fondo } = slide;
  return (
    <div
      data-slide={indice}
      data-con-fondo={fondo ? '' : undefined}
      style={variables({
        '--slide-fondo': fondo?.color,
        '--slide-velo': fondo?.velo?.color,
        '--slide-velo-opacidad': fondo?.velo?.opacidad,
      })}
    >
      {fondo?.medio && <Fondo fondo={fondo} medio={fondo.medio} span={span} prioridad={primera === null} />}
      <div
        data-grilla=""
        style={variables({
          '--filas': canvas.filas,
          '--alto': canvas.alto,
          '--alto-celular': canvas.altoCelular ? `${canvas.altoCelular}px` : null,
        })}
      >
        {slide.piezas.map((pieza) => (
          <div
            key={pieza.capa}
            data-pieza={pieza.id}
            data-tipo={pieza.contenido.tipo}
            data-al={pieza.alineacion === 'left' ? undefined : pieza.alineacion}
            data-v={pieza.vertical === 'top' ? undefined : pieza.vertical}
            data-al-celular={pieza.celular.alineacion ?? undefined}
            data-sin-celular={pieza.celular.oculta ? '' : undefined}
            data-efecto={pieza.efecto ?? undefined}
            style={variables({
              '--x': pieza.caja.x,
              '--y': pieza.caja.y,
              '--w': pieza.caja.w,
              '--h': pieza.caja.h,
              '--capa': pieza.capa,
              '--crece': pieza.contenido.tipo === 'button' ? haciaDondeCrece(pieza) : null,
              '--demora': pieza.demora ? `${pieza.demora}ms` : null,
            })}
          >
            {pieza.contenido.tipo === 'products' ? productos(pieza) : <Contenido pieza={pieza} span={span} prioridad={primera === pieza.id} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Contenido({ pieza, span, prioridad }: { pieza: Pieza; span: BlockSpan; prioridad: boolean }) {
  const c = pieza.contenido;
  switch (c.tipo) {
    case 'title':
    case 'text': {
      const Etiqueta = c.tipo === 'text' ? 'p' : (`h${c.nivel}` as const);
      return (
        <Etiqueta data-texto={c.tamano} style={variables({ '--pieza-color': c.color })}>
          {pieza.efecto === 'marquee' ? <Corre texto={c.texto.replace(/\s+/g, ' ')} px={PX_POR_LETRA[c.tamano]} /> : c.texto}
        </Etiqueta>
      );
    }
    case 'button':
      return (
        <Enlace
          href={c.href}
          nuevaPestana={c.nuevaPestana}
          data-boton={c.estilo}
          data-con-borde={c.borde ? '' : undefined}
          style={variables({ '--boton-fondo': c.fondo, '--boton-texto': c.colorDelTexto, '--boton-borde': c.borde })}
        >
          {c.texto}
        </Enlace>
      );
    case 'media':
      return (
        <Enlace
          href={c.href}
          aria-label={c.href ? (c.alt ?? 'Ver más') : undefined}
          data-medio=""
          data-entera={c.entera ? '' : undefined}
          data-auto={c.proporcionCelular === 'auto' ? '' : undefined}
          style={variables({
            '--proporcion-celular': PROPORCION_CELULAR[c.proporcionCelular],
            '--foto-lugar': c.entera ? `${pieza.alineacion} ${pieza.vertical}` : null,
          })}
        >
          <FotoOVideo
            medio={c.medio}
            alt={c.alt ?? ''}
            sizes={sizesDeBloque(span, { parte: pieza.caja.w / 12, recortada: !c.medio.fotoCelular && !c.entera && c.proporcionCelular !== 'auto' })}
            prioridad={prioridad}
          />
        </Enlace>
      );
    case 'countdown':
      return (
        <>
          {c.hasta !== null && <CuentaRegresiva hasta={c.hasta} cifras={c.cifras} color={c.color ?? undefined} />}
          {c.alTerminar && (
            <p data-texto="m" data-al-terminar="" style={variables({ '--pieza-color': c.color })}>
              {c.alTerminar}
            </p>
          )}
        </>
      );
    default:
      return null;
  }
}

/** <Link> a la tienda, <a> si sale; sin un destino que sirva, una caja común. */
function Enlace({
  href,
  nuevaPestana = false,
  children,
  ...props
}: {
  href: string | null;
  nuevaPestana?: boolean;
  children: ReactNode;
  style?: CSSProperties;
  'aria-label'?: string;
  [data: `data-${string}`]: string | undefined;
}) {
  const link = resolveHref(href, linkOptions());
  if (!link) return <div {...props}>{children}</div>;
  const destino = { href: link.href, ...(nuevaPestana ? { target: '_blank', rel: 'noopener noreferrer' } : {}) };
  return link.external ? (
    <a {...destino} {...props}>
      {children}
    </a>
  ) : (
    <Link {...destino} {...props}>
      {children}
    </Link>
  );
}

/** El texto repetido en dos mitades iguales: la primera copia se lee, las demás son dibujo. */
function Corre({ texto, px }: { texto: string; px: number }) {
  const { veces, segundos } = textoQueCorre(texto.length, px);
  return (
    <span data-corre="" style={variables({ '--segundos': `${segundos}s` })}>
      {Array.from({ length: veces * 2 }, (_, i) => (
        <span key={i} aria-hidden={i > 0 || undefined}>
          {texto}
        </span>
      ))}
    </span>
  );
}

function Fondo({ fondo, medio, span, prioridad }: { fondo: FondoDeSlide; medio: Medio; span: BlockSpan; prioridad: boolean }) {
  return (
    <div
      data-fondo=""
      data-entera={fondo.entero ? '' : undefined}
      aria-hidden="true"
      style={variables({ '--foto-lugar': fondo.posicion === 'center' ? null : `center ${fondo.posicion}` })}
    >
      <FotoOVideo medio={medio} alt="" sizes={sizesDeBloque(span, { recortada: !medio.fotoCelular && !fondo.entero })} prioridad={prioridad} fondo />
      {fondo.velo && <div data-velo="" />}
    </div>
  );
}

/**
 * Una foto o un video que llena su caja, con un archivo para compu y otro para
 * celular (hasta 767px). El video le gana a la foto, que queda de portada; si es
 * de una sola pantalla y la otra tiene su foto, va encima de la foto y sólo ahí.
 * Las fotos van en los tamaños de `banner` del CDN, como en los demás bloques.
 */
function FotoOVideo({
  medio,
  alt,
  sizes,
  prioridad,
  fondo,
}: {
  medio: Medio;
  alt: string;
  /** Lo que mide la caja (lib/fotos.ts). */
  sizes: string;
  prioridad: boolean;
  fondo?: boolean;
}) {
  const video = medio.video ?? medio.videoCelular;
  const foto = medio.foto ?? medio.fotoCelular;
  const soloEn = videoSoloEn(medio);
  const conFoto = foto && (!video || soloEn);
  return (
    <>
      {conFoto && (
        <picture>
          {medio.fotoCelular && medio.fotoCelular !== foto && (
            <source media="(max-width: 767px)" srcSet={fotoSrcSet(medio.fotoCelular, 'banner') ?? medio.fotoCelular} sizes={sizes} />
          )}
          <img
            data-foto=""
            {...fotoProps(foto, 'banner', sizes)}
            alt={alt}
            loading={prioridad ? 'eager' : 'lazy'}
            fetchPriority={prioridad ? 'high' : 'auto'}
            decoding="async"
          />
        </picture>
      )}
      {video && (
        <span data-foto="" data-video="" data-solo={soloEn ?? undefined}>
          <LazyVideo
            src={video}
            mobileSrc={medio.videoCelular}
            poster={conFoto ? null : fotoSrc(foto, 'banner')}
            eager={prioridad && !conFoto}
            fondo={fondo}
            etiqueta={conFoto ? undefined : alt || undefined}
          />
        </span>
      )}
    </>
  );
}
