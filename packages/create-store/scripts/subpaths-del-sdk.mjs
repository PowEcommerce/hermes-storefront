// Las plantillas importan `@hermesecommerce/storefront/<algo>`: la versión del SDK
// que instala una tienda nueva tiene que traer todos esos subpaths, o la tienda
// recién creada no compila. publish.yml lo corre antes de publicar create-store,
// contra lo que HAY en npm (que la versión exista no alcanza).
//
//   node scripts/subpaths-del-sdk.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SDK = '@hermesecommerce/storefront';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));

/** Los subpaths del SDK que nombra un código: `.`, `./next`, `./fotos`… */
export function subpathsEn(fuente) {
  return [...fuente.matchAll(/['"]@hermesecommerce\/storefront(\/[\w./-]+)?['"]/g)].map((m) => `.${m[1] ?? ''}`);
}

/** Los que usan las dos plantillas del repo, sin repetir. */
export function subpathsDeLasPlantillas() {
  const archivos = execFileSync('git', ['ls-files', '-z', '--', 'starter', 'starter-demo'], { cwd: REPO, encoding: 'utf8' });
  const codigo = archivos.split('\0').filter((a) => /\.[cm]?[jt]sx?$/.test(a));
  return [...new Set(codigo.flatMap((a) => subpathsEn(readFileSync(join(REPO, a), 'utf8'))))].sort();
}

/** Los usados que no están en el `exports` de un package.json. */
export const faltantes = (usados, exportsDelSdk) => usados.filter((s) => !Object.hasOwn(exportsDelSdk ?? {}, s));

/** De las versiones que cumplen el rango, la que instala npm: la más alta. */
export function laMasAlta(versiones) {
  const n = (v) => v.split('-')[0].split('.').map(Number);
  return [versiones].flat().sort((a, b) => n(a)[0] - n(b)[0] || n(a)[1] - n(b)[1] || n(a)[2] - n(b)[2]).at(-1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rango = readFileSync(new URL('../src/create.ts', import.meta.url), 'utf8').match(/['"]@hermesecommerce\/storefront['"]\s*:\s*['"]([^'"]+)['"]/)?.[1];
  if (!rango) throw new Error('No encuentro la versión del SDK en VERSIONES_PUBLICADAS (src/create.ts)');
  const npmView = (que, campo) => {
    try {
      return JSON.parse(execFileSync('npm', ['view', que, campo, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) || 'null');
    } catch {
      return null;
    }
  };
  const version = laMasAlta(npmView(`${SDK}@${rango}`, 'version') ?? []);
  if (!version) {
    console.error(`FALTA ${SDK}@${rango}: no está en npm (o npm no contestó).`);
    process.exit(1);
  }
  const usados = subpathsDeLasPlantillas();
  const faltan = faltantes(usados, npmView(`${SDK}@${version}`, 'exports'));
  if (!usados.length || faltan.length) {
    console.error(`${SDK}@${version} no trae lo que usan las plantillas: ${faltan.join(', ') || '(no encontré ninguno)'}`);
    process.exit(1);
  }
  console.log(`OK  ${SDK}@${version} trae ${usados.join(', ')}`);
}
