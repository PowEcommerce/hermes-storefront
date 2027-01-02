// Prueba mínima del paquete BUILDEADO (dist/), ESM y CJS, sin tooling de
// test: la corre CI en Node 18 (el piso que soporta el SDK en runtime).
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const esm = await import('../dist/index.js');
const cjs = require('../dist/index.cjs');

for (const [nombre, sdk] of [
  ['esm', esm],
  ['cjs', cjs],
]) {
  const llamadas = [];
  const pow = sdk.createStorefrontClient({
    tenant: 'mimarca',
    publicToken: 'pst_' + 'a'.repeat(40),
    fetch: async (url, init) => {
      llamadas.push({ url, headers: new Headers(init.headers) });
      return new Response('{"nest":[]}', { status: 200 });
    },
  });
  assert.deepEqual(await pow.config.get(), { nest: [] });
  assert.equal(llamadas[0].url, 'https://api.pow.la/api/v2/storefront/config');
  assert.equal(llamadas[0].headers.get('x-storefront-token'), 'pst_' + 'a'.repeat(40));
  // Sin User-Agent el WAF de api.pow.la da 403 (fetch de Workers no manda uno).
  assert.match(llamadas[0].headers.get('user-agent') ?? '', /^hermes-storefront\/\d+\.\d+\.\d+/);

  const raw = JSON.stringify({ event: 'webhook/test', id: '1', timestamp: new Date().toISOString() });
  const firma = 'sha256=' + createHmac('sha256', 'whsec_x').update(raw).digest('hex');
  const ok = await sdk.verifyWebhook({ rawBody: raw, signatureHeader: firma, secret: 'whsec_x' });
  assert.equal(ok.ok, true, `${nombre}: firma válida`);
  const mala = await sdk.verifyWebhook({ rawBody: raw, signatureHeader: firma, secret: 'whsec_y' });
  assert.equal(mala.ok, false, `${nombre}: firma mala`);
  assert.deepEqual(sdk.cacheTagsFor('Pdp_show', { id: 'remera' }), ['product', 'product-remera']);
  const rv = JSON.stringify({
    event: 'storefront/revalidate',
    id: 'rv_1',
    timestamp: new Date().toISOString(),
    tags: [{ tag: 'settings', mode: 'soft' }],
  });
  const purgados = [];
  const r = await sdk.handleRevalidateWebhook({
    rawBody: rv,
    signatureHeader: 'sha256=' + createHmac('sha256', 'whsec_x').update(rv).digest('hex'),
    secret: 'whsec_x',
    onTags: (tags) => purgados.push(...tags),
  });
  assert.equal(r.status, 200, `${nombre}: revalidate`);
  assert.deepEqual(purgados, [{ tag: 'settings', mode: 'soft' }]);
  console.log(`${nombre}: OK (node ${process.version})`);
}

// El subpath /next importa `next/cache` sin empaquetarlo (peer opcional).
import { readFileSync } from 'node:fs';
for (const f of ['../dist/next.js', '../dist/next.cjs']) {
  const codigo = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(codigo, /["']next\/cache["']/, `${f}: next/cache externo`);
}
console.log('next: next/cache queda externo');

// El subpath /search (buscador inteligente) es liviano y anda en ESM y CJS.
const busquedaEsm = await import('../dist/search.js');
const busquedaCjs = require('../dist/search.cjs');
for (const b of [busquedaEsm, busquedaCjs]) {
  assert.equal(b.SEARCH_APP_SLUG, 'buscador-inteligente');
  assert.equal(b.isAppEnabled({ apps: { 'buscador-inteligente': { installed: true, enabled: true } } }, b.SEARCH_APP_SLUG), true);
  assert.equal(typeof b.createSearchEventsRoute, 'function');
  // Fuera del navegador no hace nada (y nunca tira).
  b.sendSearchEvents([{ type: 'search' }]);
}
for (const f of ['../dist/search.js', '../dist/search.cjs']) {
  const codigo = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /node:crypto|next\/cache/, `${f}: sin dependencias de Node ni de Next`);
}
console.log('search: OK');

// El subpath /gopersonal (app Go Personal) es liviano y anda en ESM y CJS.
const gpEsm = await import('../dist/gopersonal.js');
const gpCjs = require('../dist/gopersonal.cjs');
for (const g of [gpEsm, gpCjs]) {
  assert.deepEqual(g.goPersonalFrom({ gopersonal: { sdk_enabled: true, client_id: 'x', push_enabled: true } }), {
    sdkEnabled: true,
    clientId: 'x',
    pushEnabled: true,
  });
  assert.equal(typeof g.createGoPersonalServiceWorkerRoute, 'function');
  // Fuera del navegador no hace nada (y nunca tira).
  g.loadGoPersonal('x');
  g.trackGoPersonalProductView(1);
}
for (const f of ['../dist/gopersonal.js', '../dist/gopersonal.cjs']) {
  const codigo = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /node:crypto|next\/cache/, `${f}: sin dependencias de Node ni de Next`);
}
console.log('gopersonal: OK');

// El subpath /gtm (Google Tag Manager) es lógica pura y anda en ESM y CJS.
for (const g of [await import('../dist/gtm.js'), require('../dist/gtm.cjs')]) {
  const gtm = g.gtmFrom({ checkout: { config: { gtm: 'GTM-ABC1234' } } }, { hosted: true });
  assert.deepEqual(gtm, { containerId: 'GTM-ABC1234', gatewayPath: '/gtg/' });
  assert.match(g.gtmScript(gtm), /GTM-ABC1234/);
  assert.equal(g.gtmFrom({ checkout: null }, { hosted: true }), null);
  const compra = g.gtmPurchaseFrom({ status: 'completed', payment_status: 'paid', order_id: 1, amount: 2, currency: 'ARS' });
  assert.equal(compra.ecommerce.transaction_id, '1');
  assert.equal(g.trackGtmPurchase(compra), false); // sin navegador
}
console.log('gtm: OK');

// El subpath /navigation son client components: sin 'use client' en el dist/, el layout no buildea.
for (const f of ['../dist/navigation.js', '../dist/navigation.cjs']) {
  const codigo = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(codigo.slice(0, 40), /["']use client["']/, `${f}: 'use client'`);
  assert.match(codigo, /["']react["']/, `${f}: react externo`);
}
for (const n of [await import('../dist/navigation.js'), require('../dist/navigation.cjs')]) {
  for (const k of ['NavigationProgress', 'LinkClickGuard', 'onRouterTransitionStart']) assert.equal(typeof n[k], 'function');
}
console.log('navigation: OK');

// El subpath /fotos es lógica pura (servidor y cliente) y anda en ESM y CJS.
for (const f of [await import('../dist/fotos.js'), require('../dist/fotos.cjs')]) {
  assert.equal(
    f.fotoSrc('https://mimarca.powcdn.com/uploads/a.jpg', 'miniatura'),
    'https://mimarca.powcdn.com/cdn-cgi/image/width=256,quality=78,format=auto/uploads/a.jpg',
  );
  assert.equal(f.fotoSrcSet('https://ejemplo.test/a.jpg', 'tarjeta'), undefined);
  assert.equal(typeof f.respaldarFotos, 'function');
}
for (const f of ['../dist/fotos.js', '../dist/fotos.cjs']) {
  const codigo = readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /["'](react|node:crypto|next\/cache)["']/, `${f}: sin dependencias`);
}
console.log('fotos: OK');

// El subpath /eslint (la regla de las fotos) lo carga ESLint: sin dependencias, en ESM y CJS.
for (const m of [await import('../dist/eslint.js'), require('../dist/eslint.cjs')]) {
  assert.equal(m.reglasDeFotos.rules['hermes/foto-achicada'], 'error');
  assert.equal(typeof m.reglasDeFotos.plugins.hermes.rules['foto-achicada'].create, 'function');
}
for (const f of ['../dist/eslint.js', '../dist/eslint.cjs']) {
  assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /^\s*import\s|^[^/]*\brequire\(/m, `${f}: sin dependencias`);
}
console.log('eslint: OK');

// El subpath /opennext (la caché del hosting) carga y arma la configuración en ESM y CJS.
for (const m of [await import('../dist/opennext.js'), require('../dist/opennext.cjs')]) {
  const c = m.hermesCache();
  assert.ok(c && typeof c === 'object' && Object.keys(c).length > 0);
}
console.log('opennext: OK');
