# Publicar en npm

Tres paquetes de este repo se publican en npm, en la org
[`hermesecommerce`](https://www.npmjs.com/org/hermesecommerce), con licencia MIT:

| Carpeta | Paquete | Tag |
|---|---|---|
| `packages/storefront/` | `@hermesecommerce/storefront` | `storefront-v<versión>` |
| `packages/cli/` | `@hermesecommerce/cli` | `cli-v<versión>` |
| `packages/create-store/` | `@hermesecommerce/create-store` (template = `starter/`) | `create-store-v<versión>` |

Publica el workflow [`.github/workflows/publish.yml`](../.github/workflows/publish.yml).
Nadie publica desde su máquina.

## Qué hace el workflow

1. Se dispara con el push de un tag (`storefront-v*`, `cli-v*`,
   `create-store-v*`) o a mano (`workflow_dispatch`, con el paquete y
   `dry_run`, que por default es `true`).
2. Verifica que el tag coincida con la `version` del `package.json` del
   paquete y que esa versión no esté publicada.
3. `npm ci --ignore-scripts` (sólo el lockfile, sin scripts de instalación) y
   los mismos checks del CI: typecheck, tests, build y smoke del `dist/` en
   Node 22 y Node 18 (más `check:generated` en el SDK).
4. `create-store`: verifica con `npm view` que las versiones del SDK y de la
   CLI que pide el template (`VERSIONES_PUBLICADAS` en
   `packages/create-store/src/create.ts`) ya estén en npm, y que ese SDK traiga
   los subpaths que importan las plantillas (`/next`, `/fotos`…:
   `scripts/subpaths-del-sdk.mjs`).
5. Verifica que el commit esté en `main` (`git merge-base --is-ancestor
   $GITHUB_SHA origin/main`; en una simulación sólo avisa).
6. Arma el tarball (`npm pack`, que corre el `prepack`: build, y en
   `create-store` además la copia de los dos templates: `starter-demo/` en
   `templates/demo` y `starter/` en `templates/skeleton`) y falla si
   lleva algo interno: [`scripts/tarball-sin-internos.sh`](../scripts/tarball-sin-internos.sh)
   (hosts internos, IPs privadas, tokens con valor, access keys de AWS,
   claves PEM, IDs de 32 hex, rutas locales y nombres de marcas). Si aparece
   un falso positivo legítimo se agrega en `EXCEPCIONES` del script, puntual
   y con el porqué.
7. Todo lo anterior corre en el job `build`, sin `id-token` ni secretos, y
   sube el `.tgz` como artifact. El job `publish` (`needs: build`,
   environment `npm`, `id-token: write`) baja ese mismo `.tgz`, verifica su
   sha256 y hace `npm publish <tgz> --access public --provenance` (con
   `dry_run`, `--dry-run`). No vuelve a buildear.
8. **Provenance**: npm guarda una atestación firmada (Sigstore) de qué repo,
   workflow y commit produjo el tarball; se ve en la página del paquete
   («Built and signed on GitHub Actions») y se verifica con
   `npm audit signatures`. Necesita `id-token: write` y que el `repository`
   del `package.json` apunte a este repo (ya lo hace).

Las acciones de GitHub están fijadas por SHA completo (el comentario al lado
dice la versión); Dependabot las actualiza.

## Configurar una vez

1. **2FA** en tu cuenta de npm y exigida en la org (`hermesecommerce` →
   Settings → «Require two-factor authentication»).
2. **Trusted Publisher en cada paquete** (sin token: npm acepta la
   publicación por OIDC sólo desde este workflow). En npmjs.com → el paquete
   → **Settings** → **Trusted Publisher** → **GitHub Actions**:
   - Organization or user: `PowEcommerce`
   - Repository: `hermes-storefront`
   - Workflow filename: `publish.yml`
   - Environment name: `npm`
   - Allowed actions: tildar `npm publish` (por defecto viene sólo
     `npm stage publish`)

   O desde la terminal, con la sesión de npm iniciada:

   ```bash
   npx npm@11.21.3 trust github @hermesecommerce/<paquete> --file publish.yml \
     --repo PowEcommerce/hermes-storefront --env npm --allow-publish
   ```

   Configuralo justo antes de publicar: si no hay una publicación exitosa en
   2 días, npm la da por vencida y hay que borrarla (`npm trust revoke`) y
   crearla de nuevo.

   Un paquete nuevo tiene que existir en npm antes de poder configurarlo: su
   primera publicación va a mano, con la cuenta de la org.
3. **Environment `npm`** en GitHub (Settings → Environments → New
   environment `npm`):
   - Required reviewers: `Martink137`.
   - Deployment branches and tags → «Selected branches and tags» → tag rule
     `*-v*`.
   - Sin secretos: no hace falta ningún token de npm guardado en GitHub.
4. En cada paquete → Settings → **Publishing access** → «Require two-factor
   authentication and disallow tokens». Desde ahí ningún token puede publicar.
5. Si queda un token de antes, borralo del environment y revocalo en npmjs.com
   después de la primera publicación buena.

Si `npm publish` contesta `404 Not Found - PUT …` con la provenance ya
firmada, npm no reconoció a quien publica: el Trusted Publisher de ese paquete
falta, venció, no coincide con esos datos o no tiene permiso para
`npm publish`. El motivo sale en el log, que va en modo verbose. (Con el token de antes, era lo que
contestaba cuando el token no servía más; así falló `storefront-v0.5.0` el
22/12/2026.)

## Sacar una versión

1. **PR con el bump**: subí la `version` del paquete
   (`npm version <patch|minor|major> --no-git-tag-version` dentro de la
   carpeta, que también actualiza el `package-lock.json`). En
   `create-store`, además, `VERSION` en `src/create.ts`; y si cambió la
   versión del SDK o la CLI que tiene que usar una tienda nueva,
   `VERSIONES_PUBLICADAS` (un test verifica que coincidan con los
   `package.json`). Mergeá el PR a `main`.
2. **Tag sobre `main`** (después del merge):

   ```bash
   git checkout main && git pull
   git tag cli-v0.1.1 && git push origin cli-v0.1.1
   ```

3. Aprobá el job `publish` (environment `npm`) y mirá el run en Actions. Si
   falla antes de `npm publish`, no se publicó nada: arreglá, borrá el tag
   (`git push origin :refs/tags/cli-v0.1.1 && git tag -d cli-v0.1.1`) y
   volvé a taggear.

Para probar sin publicar: Actions → «Publicar en npm» → Run workflow, elegí
el paquete y dejá `dry_run` tildado. Un dispatch con `dry_run` destildado
sólo publica si se corre desde el tag del paquete («Use workflow from» → el
tag).

## Primera publicación (orden)

`create-store` genera tiendas que dependen del SDK y de la CLI publicados,
así que van primero:

1. `git tag storefront-v0.1.0 && git push origin storefront-v0.1.0`
2. Con el anterior en verde: `git tag cli-v0.1.0 && git push origin cli-v0.1.0`
3. Con los dos en npm: `git tag create-store-v0.1.0 && git push origin create-store-v0.1.0`

El workflow de `create-store` falla si las versiones que pide el template
todavía no están publicadas. Después, probalo de punta a punta:
`npm create @hermesecommerce/store mi-tienda`.

## Una versión publicada no se reemplaza

npm no deja volver a publicar el mismo número de versión, ni siquiera
después de un `unpublish`. Si salió algo mal:

- Publicá una versión nueva con el arreglo (bump + tag, como siempre).
- Deprecá la mala para que npm avise al instalarla:

  ```bash
  npm deprecate @hermesecommerce/cli@0.1.1 "Usá 0.1.2: <motivo>"
  ```

- Si lo que salió mal es un secreto en el tarball: rotalo primero
  ([`SECURITY.md`](../SECURITY.md)).
