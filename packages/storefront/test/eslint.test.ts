import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { reglasDeFotos } from '../src/eslint';

const linter = new Linter();
const marca = (codigo: string, opciones: object[] = [], archivo = 'a.jsx') =>
  linter
    .verify(
      codigo,
      [
        { files: ['**/*.{js,jsx}'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
        { ...reglasDeFotos, rules: { 'hermes/foto-achicada': ['error', ...opciones] } },
      ] as Linter.Config[],
      { filename: archivo },
    )
    .map((m) => m.messageId ?? m.message);

describe('hermes/foto-achicada', () => {
  it('marca una foto que no pasó por las funciones', () => {
    for (const mal of [
      '<img src={p.image} alt="" />',
      '<img src={p.image} {...fotoProps(p.image, "tarjeta", "25vw")} alt="" />',
      '<img src="https://mimarca.powcdn.com/a.jpg" alt="" />',
      '<img src="//mimarca.powcdn.com/a.jpg" alt="" />',
      '<img {...foto} alt="" />',
      '<img {...props} />',
      '<img alt="" />',
      '<img src={si ? "/logo.svg" : p.image} alt="" />',
      '<img src={p.image ?? "/logo.svg"} alt="" />',
      '<img src={`${base}/a.jpg`} alt="" />',
      '<img src={fotoOriginal(p.image)} alt="" />',
      'const otra = p.image; <img src={otra} alt="" />',
      'let otra = "/a.svg"; otra = p.image; <img src={otra} alt="" />',
      '<picture><source srcSet={celular} /></picture>',
      '<picture><source srcSet={fotoSrcSet(a, "banner") ?? b} sizes="100vw" /></picture>',
      '<video poster={poster} />',
      '<div style={{ backgroundImage: `url(${foto})` }} />',
      '<div style={{ "--fondo": `url(${JSON.stringify(foto)})` }} />',
      '<div style={{ backgroundImage: "url(" + foto + ")" }} />',
      '<link rel="preload" as="image" href={foto} />',
      'preload(foto, { as: "image" })',
      'createElement("img", { src: foto })',
      '<img {...(si ? fotoProps(p.image, "tarjeta", "25vw") : foto)} alt="" />',
      '<img {...(si ? null : undefined)} alt="" />',
      'const i = new Image(); i.src = p.image;',
      'new Image().src = `https://mimarca.powcdn.com/${ruta}`;',
      'const i = document.createElement("img"); i.src = p.image;',
      '<img src={"https://mimarca.powcdn.com/" + ruta} alt="" />',
      '<img src={base + "/a.svg"} alt="" />',
      '<img src={`https://${host}/a.jpg`} alt="" />',
      // Listas que no son sólo de la tienda, o que no están en el archivo.
      'const L = [{ foto: "/a.svg" }, { foto: p.image }]; L.map((x) => <img src={x.foto} alt="" />)',
      'const L = ["/a.svg", ...fotos]; L.map((x) => <img src={x} alt="" />)',
      'const M = { a: "/a.svg", ...otros }; <img src={M[tipo]} alt="" />',
      'const M = { a: "/a.svg", b: p.image }; <img src={M[tipo]} alt="" />',
      'let L = ["/a.svg"]; L = fotos; L.map((x) => <img src={x} alt="" />)',
      'import { L } from "./l"; L.map((x) => <img src={x.icono} alt="" />)',
      'productos.map((p) => <img src={p.image} alt="" />)',
      'productos.map(({ image }) => <img src={image} alt="" />)',
      'const M = { a: { src: p.image } }; <img {...M[tipo]} alt="" />',
      'const { image } = p; <img src={image} alt="" />',
    ])
      expect(marca(mal), mal).toEqual(['suelta']);
  });

  it('el srcSet sin `sizes`, el tamaño a mano y `next/image`', () => {
    expect(marca('<picture><source srcSet={fotoSrcSet(a, "banner")} /></picture>')).toEqual(['sinSizes']);
    for (const mal of ['const u = `${host}/cdn-cgi/image/width=500/${ruta}`;', "const B = '/cdn-cgi/image';", "const u = '/cdn-cgi/image/format=json,width=500/a.jpg';"])
      expect(marca(mal), mal).toEqual(['aMano']);
    expect(marca("import Image from 'next/image';")).toEqual(['nextImage']);
    expect(marca("import Image from 'next/legacy/image';")).toEqual(['nextImage']);
  });

  it('no molesta a las que están bien', () => {
    for (const bien of [
      '<img {...fotoProps(p.image, "tarjeta", "25vw")} alt="" />',
      '<img {...fotos.fotoProps(p.image, "tarjeta", "25vw")} alt="" />',
      '<img {...(pedir ? fotoProps(p.image, "tarjeta", "25vw") : {})} alt="" />',
      'const foto = fotoProps(p.image, "ficha", "50vw"); <img {...foto} alt="" />',
      '<img src={fotoSrc(p.image, "miniatura")} alt="" />',
      '<img src="/logo.svg" alt="" />',
      '<img src={si ? "/a.svg" : "/b.svg"} alt="" />',
      '<img src={`/talles/${n}.svg`} alt="" />',
      'import logo from "./logo.png"; <img src={logo.src} alt="" />',
      '<img src="/a.webp" srcSet="/a.webp 1000w, /b.webp 2000w" sizes="100vw" alt="" />',
      '<picture><source srcSet={fotoSrcSet(f.url, "banner", 750) ?? f.url} sizes="100vw" {...medidas} /></picture>',
      '<video poster={fotoSrc(poster, "banner") || undefined}><source src={mp4} /></video>',
      '<div style={{ backgroundImage: `url(${JSON.stringify(fotoSrc(foto, "ficha"))})` }} />',
      'const u = `${origen}/cdn-cgi/image/format=json${ruta}`;',
      '<Foto src={p.image} />',
      '<a href={p.image}>Ver</a>',
      '<img {...(si ? fotoProps(p.image, "tarjeta", "25vw") : null)} alt="" />',
      '<img {...(si ? fotoProps(p.image, "tarjeta", "25vw") : undefined)} alt="" />',
      '<img {...(si && fotoProps(p.image, "tarjeta", "25vw"))} alt="" />',
      '<img src={"/img/" + n + ".svg"} alt="" />',
      '<img src="https://ejemplo.test/sello.png" alt="" />',
      // Listas y mapas de íconos escritos en el archivo.
      'const R = [{ icono: "/a.svg" }, { icono: "/b.svg" }]; R.map((r) => <img src={r.icono} alt="" />)',
      'const R = [{ icono: "/a.svg" }, { nombre: "sin" }]; R.map(({ icono: i }) => i && <img src={i} alt="" />)',
      '["/a.svg", "/b.svg"].map((src) => <img src={src} alt="" />)',
      'const M = { a: "/a.svg", b: "/b.svg" }; <img src={M[tipo]} alt="" />',
      'const M = { a: { src: "/a.svg", alto: 2 } }; <img src={M[tipo].src} alt="" />',
      'const M = { a: { src: "/a.svg", width: 2 } }; <img {...M[tipo]} alt="" />',
      'const M = { a: { src: "/a.svg" } }; const { src } = M[tipo]; <img src={src} alt="" />',
      'const M = { a: "/a.svg", b: "/b.svg" }; const i = M[tipo]; <img src={i} alt="" />',
      'import visa from "./visa.svg"; const T = [{ logo: visa }]; T.map((t) => <img src={t.logo.src} alt="" />)',
      'import logo from "./logo.png"; <img {...logo} alt="" />',
      // Un píxel de medición, o avisar cuándo cargó otra.
      'const i = new Image(); i.src = "https://ejemplo.test/tr?ev=PageView";',
      'new Image().src = `https://ejemplo.test/tr?id=${id}`;',
      'const i = new Image(); i.onload = listo; i.src = fotoSrc(p.image, "ficha");',
      'const i = new Image();',
      '<link rel="canonical" href={url} />',
      'createElement("img", fotoProps(p.image, "tarjeta", "25vw"))',
    ])
      expect(marca(bien), bien).toEqual([]);
  });

  it('con una función propia, si se la nombra', () => {
    const codigo = '<img {...miFoto(p.image)} alt="" />';
    expect(marca(codigo)).toEqual(['suelta']);
    expect(marca(codigo, [{ funciones: ['miFoto'] }])).toEqual([]);
  });

  it('las pruebas de la tienda quedan afuera', () => {
    expect(marca('<img src={foto} alt="" />', [], 'test/foto.jsx')).not.toContain('suelta');
    expect(marca('<img src={foto} alt="" />', [], 'components/foto.test.jsx')).not.toContain('suelta');
  });

  it('el mensaje dice qué usar', () => {
    const m = reglasDeFotos.plugins.hermes.rules['foto-achicada'].meta.messages.suelta;
    for (const t of ['@hermesecommerce/storefront/fotos', 'fotoProps(src, uso, sizes)', 'fotoSrcSet', 'fotoSrc(', "'tarjeta'"]) expect(m).toContain(t);
  });
});
