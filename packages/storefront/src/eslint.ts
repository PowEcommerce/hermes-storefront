/**
 * `@hermesecommerce/storefront/eslint` — la regla que no deja poner una foto de
 * Hermes sin achicar. En el `eslint.config.mjs` de la tienda:
 *
 *   import { reglasDeFotos } from '@hermesecommerce/storefront/eslint';
 *   export default defineConfig([...nextVitals, ...nextTs, reglasDeFotos]);
 *
 * Una dirección suelta en un `<img>` baja el archivo original, que pesa varias
 * veces más, y en la pantalla no se nota. La regla marca todo `src`, `srcSet`,
 * `poster`, `url(…)` o precarga de una foto que salga de una variable sin pasar
 * por `@hermesecommerce/storefront/fotos`.
 *
 * Sin dependencias: ESLint la corre, acá no se importa.
 */

/* Los nodos del código, como los da el parser de la tienda (espree o TypeScript). */
type Nodo = any;

/** La forma de una regla de ESLint, sin depender de sus tipos. */
export interface ReglaDeEslint {
  meta: { type: 'problem'; docs: { description: string }; schema: object[]; messages: Record<string, string> };
  create(context: Nodo): Record<string, (nodo: Nodo) => void>;
}

/** Devuelven lo que lleva un `<img>`. */
const PROPS = ['fotoProps'];
/** Devuelven una dirección ya en su tamaño. */
const DIRECCION = ['fotoSrc', 'fotoSrcSet'];

const TIPOS = ['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression', 'TSTypeAssertion', 'ChainExpression'];
const ETIQUETAS = ['img', 'source', 'video', 'image', 'link'];

/** Un archivo de la tienda (`/logo.svg`) o uno escrito en el código. */
const LOCAL = /^(?:\/(?!\/)|data:)/;
/** Un tamaño escrito a mano. `format=json` solo no es una foto: son sus medidas. */
const A_MANO = /cdn-cgi\/image(?!\/format=json(?![\w,]))/;
/** Una dirección escrita de otro sitio (un píxel, un sello): no es una foto del catálogo. */
const OTRO_SITIO = /^https?:\/\/(?![^/?#]*\.powcdn\.com(?:[/?#:]|$))[^/?#]+[/?#]/i;
const ABRE_URL = /url\(\s*["']?$/;

const sinTipos = (n: Nodo): Nodo => (n && TIPOS.includes(n.type) ? sinTipos(n.expression) : n);
const nombreDe = (n: Nodo): string | null => (n.type === 'Identifier' ? n.name : n.type === 'MemberExpression' && !n.computed ? n.property.name : null);
/** `{}`, `null`, `undefined` o `false`: desparramarlos no agrega nada. */
const esVacio = (nodo: Nodo): boolean => {
  const n = sinTipos(nodo);
  return (n?.type === 'ObjectExpression' && !n.properties.length) || (n?.type === 'Literal' && !n.value) || (n?.type === 'Identifier' && n.name === 'undefined');
};
const empiezaBien = (direccion: string): boolean => LOCAL.test(direccion) || OTRO_SITIO.test(direccion);
/** El nombre de una propiedad escrita (`{ src }`, `{ 'src': … }`), o null. */
const claveDe = (p: Nodo): string | null => (p.computed ? null : String(p.key.name ?? p.key.value));
/** Los que recorren una lista y le pasan cada elemento a una función. */
const RECORREN = ['map', 'flatMap', 'forEach', 'filter'];
const valorDe = (atributo: Nodo): Nodo => (atributo.value?.type === 'JSXExpressionContainer' ? atributo.value.expression : atributo.value);

export const fotoAchicada: ReglaDeEslint = {
  meta: {
    type: 'problem',
    docs: { description: 'Las fotos de Hermes van en los tamaños fijos del CDN.' },
    schema: [
      {
        type: 'object',
        properties: { funciones: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      suelta:
        "Así se baja la foto original, que pesa varias veces más. Usá `@hermesecommerce/storefront/fotos`: en un <img>, {...fotoProps(src, uso, sizes)}; en un <source>, srcSet={fotoSrcSet(src, uso)}; donde entra una sola dirección (poster, url()), fotoSrc(src, uso). `uso` es 'miniatura', 'tarjeta', 'ficha' o 'banner', y `sizes`, lo que mide la caja en la pantalla. Una imagen de public/ o de otro sitio vuelve como está.",
      aMano:
        'El tamaño de una foto no se escribe a mano: cada ancho distinto se factura todos los meses por cada foto. Usá fotoProps, fotoSrcSet o fotoSrc de `@hermesecommerce/storefront/fotos`.',
      sinSizes: 'Falta `sizes`: lo que mide la caja en la pantalla (por ejemplo, "(min-width: 768px) 25vw, 50vw"). Sin eso, el navegador baja la foto más grande.',
      nextImage: '`next/image` inventa sus propios anchos. Usá <img {...fotoProps(src, uso, sizes)} />, de `@hermesecommerce/storefront/fotos`.',
    },
  },

  create(context) {
    const { sourceCode } = context;
    const propias: string[] = context.options[0]?.funciones ?? [];
    const props = [...PROPS, ...propias];
    const direccion = [...DIRECCION, ...propias];

    const definicion = (id: Nodo): Nodo => {
      for (let a = sourceCode.getScope(id); a; a = a.upper) {
        const v = a.set.get(id.name);
        if (v) return v.defs.length === 1 ? v.defs[0] : null;
      }
      return null;
    };
    const esConst = (d: Nodo): boolean => d?.type === 'Variable' && d.parent.kind === 'const' && !!d.node.init;
    /** Lo que vale una `const` del mismo archivo, o null. */
    const constante = (id: Nodo): Nodo => {
      const d = definicion(id);
      return esConst(d) && d.node.id.type === 'Identifier' ? d.node.init : null;
    };
    /** `import logo from './logo.svg'`: un archivo de la tienda. */
    const esImagenImportada = (nodo: Nodo): boolean => {
      const n = sinTipos(nodo);
      const d = n?.type === 'Identifier' ? definicion(n) : null;
      return d?.type === 'ImportBinding' && /\.(svg|png|jpe?g|webp|avif|gif|ico)$/i.test(d.parent.source.value);
    };

    /**
     * Todo lo que puede valer algo que sale de una lista o un mapa escritos en el
     * archivo (`ICONOS[tipo]`, `REDES.map((r) => r.icono)`), o null si no se sabe.
     */
    const valores = (nodo: Nodo, hondo = 0): Nodo[] | null => {
      const n = sinTipos(nodo);
      if (!n || hondo > 12) return null;
      const juntar = (partes: (Nodo[] | null)[]) => (partes.every(Boolean) ? (partes as Nodo[][]).flat() : null);
      if (n.type === 'ConditionalExpression') return juntar([valores(n.consequent, hondo + 1), valores(n.alternate, hondo + 1)]);
      if (n.type === 'MemberExpression') {
        const bases = valores(n.object, hondo + 1);
        return bases && juntar(bases.map((b) => dentroDe(b, n.computed ? (n.property.type === 'Literal' ? String(n.property.value) : null) : n.property.name, hondo + 1)));
      }
      if (n.type !== 'Identifier') return [n];
      const d = definicion(n);
      if (esImagenImportada(n)) return [n];
      if (esConst(d)) {
        if (d.node.id.type === 'Identifier') return valores(d.node.init, hondo + 1);
        return desarmado(d.node.id, n.name, valores(d.node.init, hondo + 1), hondo);
      }
      // El elemento de una lista: `LISTA.map((x) => …)` o `LISTA.map(({ icono }) => …)`.
      const llamada = d?.type === 'Parameter' ? d.node.parent : null;
      if (llamada?.type !== 'CallExpression' || llamada.arguments[0] !== d.node || llamada.callee.type !== 'MemberExpression') return null;
      if (!RECORREN.includes(nombreDe(llamada.callee) ?? '')) return null;
      const listas = valores(llamada.callee.object, hondo + 1);
      const elementos = listas && juntar(listas.map((l) => (l.type === 'ArrayExpression' ? dentroDe(l, null, hondo + 1) : null)));
      const parametro = d.node.params[0];
      return parametro?.type === 'Identifier' && parametro.name === n.name ? elementos : desarmado(parametro, n.name, elementos, hondo);
    };
    /** Lo que hay en `clave` de una lista o un objeto escritos; sin `clave`, todo. */
    const dentroDe = (base: Nodo, clave: string | null, hondo: number): Nodo[] | null => {
      if (esImagenImportada(base)) return clave === 'src' ? [base] : null;
      if (base.type !== 'ArrayExpression' && base.type !== 'ObjectExpression') return null;
      const partes: Nodo[] = base.type === 'ArrayExpression' ? base.elements : base.properties;
      if (partes.some((p) => !p || p.type === 'SpreadElement')) return null;
      if (base.type === 'ArrayExpression') return clave === null || /^\d+$/.test(clave) ? partes.flatMap((p) => valores(p, hondo + 1) ?? [p]) : null;
      if (partes.some((p) => p.computed)) return null;
      return partes.filter((p) => clave === null || claveDe(p) === clave).flatMap((p) => valores(p.value, hondo + 1) ?? [p.value]);
    };
    /** `{ icono }` o `{ icono: foto }`: de qué propiedad sale `nombre`. */
    const desarmado = (patron: Nodo, nombre: string, bases: Nodo[] | null, hondo: number): Nodo[] | null => {
      const p = patron?.type === 'ObjectPattern' && patron.properties.find((x: Nodo) => x.type === 'Property' && x.value.type === 'Identifier' && x.value.name === nombre);
      const partes = p && !p.computed && bases ? bases.map((b) => dentroDe(b, claveDe(p), hondo + 1)) : [null];
      return partes.every(Boolean) ? (partes as Nodo[][]).flat() : null;
    };
    const texto = (n: Nodo): string => sourceCode.getText(sinTipos(n));
    const llama = (nodo: Nodo, funciones: string[]): boolean => {
      const n = sinTipos(nodo);
      return n?.type === 'CallExpression' && funciones.includes(nombreDe(n.callee) ?? '');
    };

    /** ¿La dirección es de la tienda o ya pasó por las funciones? */
    const sirve = (nodo: Nodo, vistos = new Set<Nodo>()): boolean => {
      const n = sinTipos(nodo);
      if (!n) return true;
      if (vistos.has(n)) return n.type === 'Literal';
      vistos.add(n);
      switch (n.type) {
        case 'Literal':
          return typeof n.value !== 'string' || n.value === '' || n.value.split(/,\s+/).every(empiezaBien);
        case 'TemplateLiteral':
          return empiezaBien(n.quasis[0].value.cooked ?? '');
        // '/img/' + n + '.svg'
        case 'BinaryExpression': {
          let primero = n;
          while (primero.type === 'BinaryExpression' && primero.operator === '+') primero = sinTipos(primero.left);
          return primero.type === 'Literal' && empiezaBien(String(primero.value));
        }
        case 'ConditionalExpression':
          return sirve(n.consequent, vistos) && sirve(n.alternate, vistos);
        case 'LogicalExpression':
          // `fotoSrcSet(x) ?? x`: lo que el CDN no puede achicar va como está.
          if (['??', '||'].includes(n.operator) && llama(n.left, ['fotoSrcSet']) && texto(sinTipos(n.left).arguments[0]) === texto(n.right)) return true;
          return (n.operator === '&&' || sirve(n.left, vistos)) && sirve(n.right, vistos);
        case 'CallExpression':
          return llama(n, direccion) || (sourceCode.getText(n.callee) === 'JSON.stringify' && sirve(n.arguments[0], vistos));
        case 'Identifier':
        case 'MemberExpression': {
          if (n.name === 'undefined' || esImagenImportada(n)) return true;
          const posibles = valores(n);
          return !!posibles?.length && posibles.every((v) => v !== n && sirve(v, vistos));
        }
        default:
          return false;
      }
    };
    /** Un `{...algo}` que trae la foto ya armada (o nada). */
    const traeLaFoto = (nodo: Nodo): boolean => {
      const n = sinTipos(nodo);
      if (n?.type === 'CallExpression') return llama(n, props);
      if (n?.type === 'ConditionalExpression') {
        const ramas = [n.consequent, n.alternate];
        return ramas.every((r) => traeLaFoto(r) || esVacio(r)) && !ramas.every(esVacio);
      }
      if (n?.type === 'LogicalExpression' && n.operator === '&&') return traeLaFoto(n.right);
      if (n?.type !== 'Identifier' && n?.type !== 'MemberExpression') return false;
      if (esImagenImportada(n)) return true;
      const valor = n.type === 'Identifier' ? constante(n) : null;
      if (valor && traeLaFoto(valor)) return true;
      // Una ficha de un mapa escrito: `{...ICONOS[tipo]}`, con su `src`.
      const fichas = valores(n);
      return !!fichas?.length && fichas.every(srcEscrito);
    };
    /** Un `<img>` hecho a mano: `new Image()` o `document.createElement('img')`. */
    const esImagenSuelta = (nodo: Nodo): boolean => {
      const n = sinTipos(nodo);
      if (n?.type === 'Identifier') return !!constante(n) && esImagenSuelta(constante(n));
      if (n?.type === 'NewExpression') return n.callee.name === 'Image' || sourceCode.getText(n.callee) === 'window.Image';
      return n?.type === 'CallExpression' && sourceCode.getText(n.callee) === 'document.createElement' && n.arguments[0]?.value === 'img';
    };
    /** `{ src: '/a.svg' }` */
    const srcEscrito = (nodo: Nodo): boolean => {
      const src = sinTipos(nodo).type === 'ObjectExpression' && sinTipos(nodo).properties.find((p: Nodo) => p.type === 'Property' && claveDe(p) === 'src');
      return !!src && sirve(src.value);
    };
    /** Una sola imagen de la tienda, escrita: no lleva `sizes`. */
    const esUnaSola = (nodo: Nodo): boolean => {
      const n = sinTipos(nodo);
      const v = n?.type === 'Identifier' ? sinTipos(constante(n)) : n;
      return v?.type === 'Literal' && !/\s\d+w\b/.test(String(v.value));
    };
    const marcar = (node: Nodo, messageId: string): void => context.report({ node, messageId });

    return {
      JSXOpeningElement(el) {
        const tag = el.name.type === 'JSXIdentifier' ? el.name.name : '';
        if (!ETIQUETAS.includes(tag)) return;
        const attrs: Record<string, Nodo> = {};
        for (const a of el.attributes) if (a.type === 'JSXAttribute') attrs[String(a.name.name)] = a;
        const revisar = (...nombres: string[]) => {
          for (const n of nombres) if (attrs[n] && !sirve(valorDe(attrs[n]))) marcar(attrs[n], 'suelta');
        };

        if (tag === 'video') return revisar('poster');
        if (tag === 'image') return revisar('href');
        if (tag === 'link') {
          if (attrs.as && sinTipos(valorDe(attrs.as))?.value === 'image') revisar('href', 'imageSrcSet');
          return;
        }
        revisar('srcSet');
        if (attrs.srcSet && !attrs.sizes && sirve(valorDe(attrs.srcSet)) && !esUnaSola(valorDe(attrs.srcSet))) marcar(attrs.srcSet, 'sinSizes');
        // El `src` de un <source> es de un video.
        if (tag === 'source') return;
        revisar('src');
        if (attrs.src) return;
        // Sin `src` a la vista lo trae un `{...algo}`: tiene que ser el de las funciones.
        const sueltos = el.attributes.filter((a: Nodo) => a.type === 'JSXSpreadAttribute');
        if (!sueltos.some((a: Nodo) => traeLaFoto(a.argument))) marcar(sueltos[0] ?? el, 'suelta');
      },

      CallExpression(n) {
        const funcion = nombreDe(n.callee);
        const [que, datos] = n.arguments;
        if (funcion === 'createElement' && que?.type === 'Literal' && que.value === 'img' && datos && !traeLaFoto(datos) && !srcEscrito(datos)) marcar(n, 'suelta');
        // `preload(src, { as: 'image' })` de react-dom.
        if (
          funcion === 'preload' &&
          datos?.type === 'ObjectExpression' &&
          datos.properties.some((p: Nodo) => p.key?.name === 'as' && p.value.value === 'image') &&
          !sirve(que)
        )
          marcar(n, 'suelta');
      },

      // `const i = new Image(); i.src = …`. Un píxel de otro sitio, escrito, no es una foto.
      AssignmentExpression(n) {
        const { left, right } = n;
        if (left.type !== 'MemberExpression' || !['src', 'srcset'].includes(nombreDe(left) ?? '')) return;
        if (esImagenSuelta(left.object) && !sirve(right)) marcar(right, 'suelta');
      },

      ImportDeclaration(n) {
        if (/^next\/(legacy\/)?image$/.test(n.source.value) && n.importKind !== 'type') marcar(n, 'nextImage');
      },

      Literal(n) {
        if (typeof n.value === 'string' && A_MANO.test(n.value)) marcar(n, 'aMano');
      },

      TemplateLiteral(n) {
        if (A_MANO.test(n.quasis.map((q: Nodo) => q.value.cooked ?? '').join('${}'))) marcar(n, 'aMano');
        // Un fondo de CSS: url(${…}).
        n.expressions.forEach((x: Nodo, i: number) => {
          if (ABRE_URL.test(n.quasis[i].value.cooked ?? '') && !sirve(x)) marcar(x, 'suelta');
        });
      },

      BinaryExpression(n) {
        if (n.operator === '+' && n.left.type === 'Literal' && ABRE_URL.test(String(n.left.value)) && !sirve(n.right)) marcar(n.right, 'suelta');
      },
    };
  },
};

/**
 * Lo que va en la lista de `eslint.config.mjs`. Si envolvés `fotoProps` en una
 * función tuya, sumala: `{ ...reglasDeFotos, rules: { 'hermes/foto-achicada': ['error', { funciones: ['miFoto'] }] } }`.
 */
export const reglasDeFotos = {
  name: 'hermes/fotos',
  files: ['**/*.{js,jsx,mjs,ts,tsx,mts}'],
  ignores: ['**/*.{test,spec}.*', '**/{test,tests,__tests__}/**'],
  plugins: { hermes: { rules: { 'foto-achicada': fotoAchicada } } },
  rules: { 'hermes/foto-achicada': 'error' as const },
};
