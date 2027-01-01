// Config de @opennextjs/cloudflare para `hermes deploy` (hosting de Hermes, en
// el Cloudflare de Pow). No hace falta tocarla ni tener cuenta de Cloudflare.
// `hermesCache()`: las páginas y los datos se guardan en el hosting y se purgan
// solos cuando la marca cambia algo en el backoffice.
//
// @opennextjs/cloudflare y wrangler no son dependencias del starter: los
// instala `hermes deploy` la primera vez (devDependencies). Hasta entonces el
// typecheck no encuentra el paquete; por eso el ts-nocheck.
/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import { hermesCache } from '@hermesecommerce/storefront/opennext';

export default defineCloudflareConfig(hermesCache());
