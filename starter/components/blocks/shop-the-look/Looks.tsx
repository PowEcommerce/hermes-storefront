'use client';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ladosDeLasFichas, type Lado } from '@/lib/shop-the-look';
import styles from './Looks.module.css';

const Flecha = ({ hacia }: { hacia: 'izquierda' | 'derecha' }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={hacia === 'izquierda' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
  </svg>
);

export interface Prenda {
  href: string;
  titulo: string;
  precio: string | null;
  precioAnterior: string | null;
  agotada: boolean;
}

export interface LookParaDibujar {
  /** La foto, ya dibujada en el servidor. */
  foto: ReactNode;
  puntos: { x: number; y: number; prenda: Prenda }[];
}

const LADOS: Lado[] = ['izquierda', 'derecha'];
const enPunto = (p: { x: number; y: number }) => ({ '--x': `${p.x}%`, '--y': `${p.y}%` }) as CSSProperties;

function Ficha({ prenda: p, lado, className = '', ...resto }: { prenda: Prenda; lado?: Lado; className?: string; style?: CSSProperties; onMouseEnter?: () => void }) {
  return (
    <Link href={p.href} className={`${styles.ficha} ${className}`} data-agotada={p.agotada ? '' : undefined} {...resto}>
      {lado === 'derecha' && <Flecha hacia="izquierda" />}
      <span className={styles.texto}>
        <span className={styles.nombre}>{p.titulo}</span>
        <span className={styles.precios}>
          {p.agotada ? (
            'Agotado'
          ) : (
            <>
              {p.precioAnterior && <s className={styles.anterior}>{p.precioAnterior}</s>}
              {p.precio && <span className={p.precioAnterior ? styles.oferta : undefined}>{p.precio}</span>}
            </>
          )}
        </span>
      </span>
      {lado !== 'derecha' && <Flecha hacia="derecha" />}
    </Link>
  );
}

/**
 * Los looks. El ancho que manda es el del bloque, no el de la pantalla (ver el CSS):
 *
 *   - angosto: una fila que se desliza, con la ficha del punto tocado sobre la foto;
 *   - ancho: de a dos, con las fichas al costado de la foto. Con tres looks o más,
 *     por páginas.
 */
export default function Looks({
  titulo,
  bajada,
  colorTitulo,
  colorBajada,
  looks,
}: {
  titulo: string;
  bajada: string | null;
  colorTitulo?: string;
  colorBajada?: string;
  looks: LookParaDibujar[];
}) {
  /** El punto elegido de cada look. */
  const [elegidos, setElegidos] = useState<Record<number, number | null>>({});
  const [actual, setActual] = useState(0);
  const [pagina, setPagina] = useState(0);
  const pista = useRef<HTMLDivElement>(null);
  const paginas = Math.ceil(looks.length / 2);
  const conPaginas = paginas > 1;

  const elegir = (look: number, punto: number | null) => setElegidos((e) => ({ ...e, [look]: punto }));

  /** Dónde arranca cada look en la fila. */
  const lugares = () => {
    const hijos = [...(pista.current?.children ?? [])] as HTMLElement[];
    return hijos.map((h) => h.offsetLeft - hijos[0].offsetLeft);
  };
  const alDeslizar = () => {
    const el = pista.current;
    if (!el) return;
    const alFinal = el.scrollLeft > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    const distancias = lugares().map((l) => Math.abs(l - el.scrollLeft));
    setActual(alFinal ? looks.length - 1 : distancias.indexOf(Math.min(...distancias)));
  };

  return (
    <div className={styles.caja}>
      <section className={styles.bloque} data-looks={conPaginas ? 'varios' : looks.length} aria-label={titulo}>
        <header className={styles.cabecera}>
          <h2 className={styles.titulo} style={{ color: colorTitulo }}>
            {titulo}
          </h2>
          {bajada && (
            <p className={styles.bajada} style={{ color: colorBajada }}>
              {bajada}
            </p>
          )}
        </header>

        <div ref={pista} className={styles.pista} onScroll={alDeslizar} style={{ '--pagina': pagina } as CSSProperties}>
          {looks.map(({ foto, puntos }, i) => {
            const elegido = elegidos[i] ?? null;
            const abierto = elegido === null ? null : puntos[elegido];
            const solo = looks.length % 2 === 1 && i === looks.length - 1;
            const lados = ladosDeLasFichas(puntos.map((p) => p.x), solo, i % 2 ? 'derecha' : 'izquierda');
            return (
              <div key={i} className={styles.look} data-solo={solo ? '' : undefined} data-fuera={Math.floor(i / 2) === pagina ? undefined : ''}>
                <div className={styles.foto}>
                  {foto}
                  {puntos.map((p, j) => (
                    <button
                      key={j}
                      type="button"
                      className={styles.punto}
                      style={enPunto(p)}
                      aria-label={p.prenda.titulo}
                      aria-pressed={elegido === j}
                      data-agotada={p.prenda.agotada ? '' : undefined}
                      onClick={() => elegir(i, elegido === j ? null : j)}
                    />
                  ))}
                  {abierto && (
                    <Ficha prenda={abierto.prenda} style={enPunto(abierto)} className={`${styles.sobreLaFoto} ${abierto.y > 80 ? styles.arriba : ''}`} />
                  )}
                </div>
                {LADOS.map(
                  (lado) =>
                    lados.includes(lado) && (
                      <ul key={lado} className={styles.fichas} data-lado={lado}>
                        {puntos.map(
                          (p, j) =>
                            lados[j] === lado && (
                              <li key={j}>
                                <Ficha prenda={p.prenda} lado={lado} className={elegido === j ? styles.elegida : ''} onMouseEnter={() => elegir(i, j)} />
                              </li>
                            ),
                        )}
                      </ul>
                    ),
                )}
              </div>
            );
          })}
        </div>

        {looks.length > 1 && (
          <div className={styles.navCelular}>
            {looks.map((_, i) => (
              <button
                key={i}
                type="button"
                className={styles.paso}
                aria-label={`Look ${i + 1} de ${looks.length}`}
                aria-current={i === actual}
                onClick={() => pista.current?.scrollTo({ left: lugares()[i] })}
              />
            ))}
          </div>
        )}
        {conPaginas && (
          <div className={styles.navCompu}>
            <button type="button" className={styles.flecha} aria-label="Looks anteriores" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>
              <Flecha hacia="izquierda" />
            </button>
            {Array.from({ length: paginas }, (_, p) => (
              <button key={p} type="button" className={styles.paso} aria-label={`Página ${p + 1} de ${paginas}`} aria-current={p === pagina} onClick={() => setPagina(p)} />
            ))}
            <button type="button" className={styles.flecha} aria-label="Looks siguientes" disabled={pagina === paginas - 1} onClick={() => setPagina(pagina + 1)}>
              <Flecha hacia="derecha" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
