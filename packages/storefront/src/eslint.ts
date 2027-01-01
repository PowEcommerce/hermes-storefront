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
const ABRE_URL = /url\(\s*["']?$/;

const sinTipos = (n: Nodo): Nodo => (n && TIPOS.includes(n.type) ? sinTipos(n.expression) : n);
const nombreDe = (n: Nodo): string | null => (n.type === 'Identifier' ? n.name : n.type === 'MemberExpression' && !n.computed ? n.property.name : null);
const esVacio = (nodo: Nodo): boolean => {
  const n = sinTipos(nodo);
  return n?.type === 'ObjectExpression' && !n.properties.length;
};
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

    /** Lo que vale una `const` del mismo archivo, o null. */
    const constante = (id: Nodo): Nodo => {
      for (let a = sourceCode.getScope(id); a; a = a.upper) {
        const v = a.set.get(id.name);
        if (!v) continue;
        const d = v.defs[0];
        return v.defs.length === 1 && d.type === 'Variable' && d.parent.kind === 'const' && d.node.id.type === 'Identifier' ? d.node.init : null;
      }
      return null;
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
      if (vistos.has(n)) return false;
      vistos.add(n);
      switch (n.type) {
        case 'Literal':
          return typeof n.value !== 'string' || n.value === '' || n.value.split(/,\s+/).every((u: string) => LOCAL.test(u));
        case 'TemplateLiteral':
          return LOCAL.test(n.quasis[0].value.cooked ?? '');
        case 'ConditionalExpression':
          return sirve(n.consequent, vistos) && sirve(n.alternate, vistos);
        case 'LogicalExpression':
          // `fotoSrcSet(x) ?? x`: lo que el CDN no puede achicar va como está.
          if (['??', '||'].includes(n.operator) && llama(n.left, ['fotoSrcSet']) && texto(sinTipos(n.left).arguments[0]) === texto(n.right)) return true;
          return (n.operator === '&&' || sirve(n.left, vistos)) && sirve(n.right, vistos);
        case 'CallExpression':
          return llama(n, direccion) || (sourceCode.getText(n.callee) === 'JSON.stringify' && sirve(n.arguments[0], vistos));
        case 'Identifier': {
          if (n.name === 'undefined') return true;
          const valor = constante(n);
          return !!valor && sirve(valor, vistos);
        }
        // Una imagen importada del proyecto es un objeto, y su `.src` es un archivo de la tienda.
        case 'MemberExpression':
          return nombreDe(n) === 'src' && n.object.type === 'Identifier' && esImagenImportada(n.object);
        default:
          return false;
      }
    };
    const esImagenImportada = (id: Nodo): boolean => {
      for (let a = sourceCode.getScope(id); a; a = a.upper) {
        const d = a.set.get(id.name)?.defs[0];
        if (d) return d.type === 'ImportBinding' && /\.(svg|png|jpe?g|webp|avif|gif|ico)$/i.test(d.parent.source.value);
      }
      return false;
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
      if (n?.type === 'Identifier') {
        const valor = constante(n);
        return !!valor && traeLaFoto(valor);
      }
      return false;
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
        if (funcion === 'createElement' && que?.type === 'Literal' && que.value === 'img' && !traeLaFoto(datos)) marcar(n, 'suelta');
        // `preload(src, { as: 'image' })` de react-dom.
        if (
          funcion === 'preload' &&
          datos?.type === 'ObjectExpression' &&
          datos.properties.some((p: Nodo) => p.key?.name === 'as' && p.value.value === 'image') &&
          !sirve(que)
        )
          marcar(n, 'suelta');
      },

      NewExpression(n) {
        if (n.callee.type === 'Identifier' && n.callee.name === 'Image') marcar(n, 'suelta');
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
