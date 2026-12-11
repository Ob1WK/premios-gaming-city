# Premios Gaming City · Gala 2026

Abrí `/` en la computadora conectada al proyector y `/admin` en el celular. El panel permite avanzar, volver, saltar a una categoría y elegir el momento de revelar. En la computadora, **F** activa la pantalla completa.

La gala también se puede manejar con el teclado desde el HTML local o desde `/?local=1` en el sitio. El control local solo mueve la presentación de esa computadora.

## Vercel

1. Importá este repositorio como proyecto de Vercel. El proyecto incluye la configuración de compilación y de rutas.
2. En el proyecto, conectá **Upstash Redis** desde Storage o [Vercel Marketplace](https://vercel.com/marketplace/upstash). La integración proporciona `KV_REST_API_URL` y `KV_REST_API_TOKEN`. Si ya tenés una base Upstash, también se admiten `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.
3. En **Settings → Environment Variables**, guardá `GALA_ADMIN_PASSWORD` en **Production**. Usá una contraseña de 16 caracteres o más. Podés generar una con `node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"`.
4. Después de configurar Redis y la contraseña, volvé a desplegar. Abrí `/` y `/admin` en el mismo dominio.

Usá el enlace de producción en ambos dispositivos. Un despliegue de prueba y uno de producción tienen estados separados. Para volver a la pantalla inicial, seleccionala en el menú de `/admin`.

## Compilación

Ejecutá `node scripts/build.mjs` desde la carpeta del proyecto. La salida estática queda en `dist/` y la función de Vercel está en `api/gala.mjs`.
