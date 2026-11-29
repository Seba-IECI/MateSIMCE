# MateSIMCE con Docker

Ejecuta Next.js en producción, con Node.js 22 y usuario `node` sin privilegios. Supabase y Gemini siguen siendo servicios externos. Requiere Docker Desktop iniciado en modo **Linux containers**, Compose v2 y conexión a Internet. No necesita Node instalado en Windows.

## Preparación y ejecución en PowerShell

Desde la raíz del repositorio, entrar una sola vez a la aplicación:

```powershell
cd .\mate-simce
docker version
docker compose version
if (-not (Test-Path .env.docker)) { Copy-Item docker.env.example .env.docker }
notepad .env.docker
```

No sobrescribir `.env.docker` si ya está configurado. Completar las tres variables de Supabase del proyecto autorizado; la clave `NEXT_PUBLIC_SUPABASE_ANON_KEY` debe ser pública anon/publishable, nunca administrativa. Para Gemini, copiar únicamente la configuración vigente de servidor y habilitar `GEMINI_TUTOR_ENABLED` si corresponde. Sin Gemini se conserva el apoyo determinista.

`.env.docker` queda ignorado por Git y fuera del contexto Docker. `env_file` lo inyecta únicamente al crear el contenedor; `--env-file` proporciona las dos variables públicas para interpolar los argumentos de compilación. Los secretos no son argumentos ni se copian a ninguna etapa. Las variables del shell tienen prioridad: evitar valores públicos exportados de otro proyecto.

```powershell
# Valida sin imprimir la configuración resuelta ni sus secretos.
docker compose --env-file .env.docker config --quiet
docker compose --env-file .env.docker build
docker compose --env-file .env.docker up -d --wait

# Estado, logs, puerto y comprobación HTTP sin iniciar sesión.
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs --tail 100 web
docker compose --env-file .env.docker port web 3000
Test-NetConnection localhost -Port 3100
(Invoke-WebRequest -UseBasicParsing http://localhost:3100/icon.svg).StatusCode
(Invoke-WebRequest -UseBasicParsing http://localhost:3100/login).StatusCode
Start-Process http://localhost:3100/login

# Detener y retirar solo el contenedor y la red de este proyecto.
docker compose --env-file .env.docker down
```

El puerto está publicado solo en loopback: `localhost:3100` llega a `0.0.0.0:3000` dentro del contenedor. `up --wait` espera el healthcheck del icono, que no llama a Supabase ni a Gemini. No acredita el funcionamiento de esos servicios. No se ejecutan Cypress, seeds, migraciones ni escrituras académicas al construir o iniciar.

Si cambia una variable `NEXT_PUBLIC_*`, reconstruir y recrear con `build` y `up -d --wait`. Si cambia un secreto, basta `up -d --force-recreate --wait`. Mantener el mismo proyecto Supabase en compilación y ejecución. No subir esta imagen a un registro público: aunque las claves administrativas quedan fuera, contiene código y configuración pública del proyecto.

## Qué hace el Dockerfile

- `base`: Node.js 22 sobre Debian slim; `/app` es el directorio de trabajo.
- `dependencies`: copia los manifiestos y ejecuta `npm ci` con el lockfile. Conserva herramientas necesarias para compilar y evita descargar el navegador de Cypress mediante `CYPRESS_INSTALL_BINARY=0`; no ejecuta tests.
- `builder`: recibe solo las dos variables públicas mediante `ARG`, activa `MATESIMCE_DOCKER_BUILD` y ejecuta `npm run build`. Ese indicador genera `output: "standalone"` únicamente en Docker. No afecta al build normal de Vercel. Crea `public/` si está vacío o ausente en un checkout limpio.
- `runner`: copia solo el artefacto standalone y sus dependencias trazadas, `public/` y `.next/static/`; estos activos no se incluyen automáticamente en standalone. Las dependencias completas y el código de pruebas no se copian. `COPY --chown` permite escribir la caché de Next.js con el usuario `node`.
- `ENV`, `EXPOSE` y `CMD`: producción en `0.0.0.0:3000`, mediante `node server.js`. `EXPOSE` documenta el puerto; Compose lo publica. El healthcheck usa el cliente HTTP de Node, sin instalar curl.

La lista de inclusión de `.dockerignore` limita el contexto al código y la configuración de compilación. Además excluye `.env*`, material privado, SQL, pruebas, caches y claves incluso dentro de carpetas permitidas. El ejemplo de variables no contiene valores privados. El archivo real de entorno sigue siendo sensible: proteger sus permisos y no compartir salidas de `docker inspect`, `docker compose config` sin `--quiet` ni volcados del entorno. Los administradores del host Docker pueden leer las variables de ejecución; para un servidor compartido, valorar un gestor de secretos con los docentes.

## Auth y servidor Linux de los docentes

- Para recuperación local, autorizar manualmente `http://localhost:3100/auth/confirm` como Redirect URL en Supabase. Conservar las URLs y plantillas actuales de Vercel. El registro existente usa el Site URL de Supabase; por eso su correo de confirmación puede seguir regresando a Vercel. No se cambia esa configuración remotamente.
- La aplicación conserva cookies `Secure` en producción. Usar `localhost` para la prueba local y HTTPS para un dominio o IP del servidor; no desactivar esa protección. Si el navegador no admite la excepción de localhost, utilizar un proxy HTTPS local.
- Linux: instalar Docker Engine y Compose v2, provisionar `.env.docker` fuera de Git con permisos restrictivos (`chmod 600 .env.docker`) y usar los mismos comandos Compose. Confirmar arquitectura de CPU y recursos suficientes para compilar; una imagen construida en x86-64 no se debe asumir compatible con ARM64.
- El binding de loopback permite un proxy HTTPS del host o un túnel `ssh -L 3100:127.0.0.1:3100 usuario@servidor`. Para publicar un dominio, acordar DNS, TLS y firewall; no abrir PostgreSQL ni añadir contenedores de base de datos.
- El proxy debe conservar `Host`, `Origin` y `X-Forwarded-Proto`, sin cachear páginas autenticadas o respuestas de Server Actions. Un único contenedor es suficiente para esta evaluación; varias réplicas requieren revisar coordinación y claves de Server Actions por separado.
- La recuperación de contraseña actual admite únicamente el dominio vigente de Vercel y localhost. Un dominio docente nuevo requerirá una revisión posterior y acotada de esa lista permitida, además de las Redirect URLs y plantillas de Supabase. No se amplía en esta tarea.
- La base, los roles, RLS y las funciones de ensayo deben existir en Supabase. Docker no instala ni modifica ese esquema. Usar un proyecto aislado si se van a crear intentos durante pruebas automatizadas. Las pruebas de salud locales no requieren cuentas.

## Fallos frecuentes y comprobaciones

- **Motor no disponible / HTTP 500 en `dockerDesktopLinuxEngine`**: Compose puede validar YAML sin motor, pero no construir ni iniciar. Abrir Docker Desktop, esperar a que el motor esté listo y revisar `docker version` y `docker info`. Si persiste, revisar el diagnóstico de Docker Desktop/WSL2 o reiniciarlo manualmente considerando otros contenedores; no borrar imágenes ni restablecer Docker de fábrica.
- **Falla `next/font/google` o npm**: el build descarga dependencias y las fuentes Geist. Revisar DNS, proxy y salida HTTPS hacia npm, Google Fonts y los registros de Docker; no desactivar TLS.
- **Falta una variable**: revisar `.env.docker` sin imprimirlo en reportes. `config --quiet` detecta variables públicas vacías; las privadas son necesarias al usar las funciones académicas correspondientes.
- **Puerto ocupado**: `Get-NetTCPConnection -LocalPort 3100 -State Listen`; identificar el proceso antes de detener nada. `EXPOSE` por sí solo no publica puertos.
- **Login o catálogo falla con HTTP accesible**: revisar conectividad HTTPS hacia Supabase y que sus variables públicas coincidan con las usadas en el build. No cambiar RLS para resolver un problema del contenedor.
- **Gemini devuelve 429/503**: revisar logs sin compartir datos sensibles; el tutor conserva su respaldo validado y no cambia calificaciones.

## Validación realizada el 14 de noviembre de 2026

- TypeScript y ESLint aprobaron. Compose validó sintaxis, interpolación y archivo de entorno usando valores ficticios temporales.
- El build Linux de producción aprobó con `npm ci`, Next.js 16.4.1 y Node.js 22.23.5. El contenedor iniciado mediante Compose quedó `healthy`, con UID 1000 y binding `127.0.0.1:3100 -> 3000`.
- HTTP local: `/login`, `/icon.svg`, un CSS y un JavaScript generados respondieron 200. La inspección de 1.334 archivos de texto no detectó patrones de claves privadas; tampoco había `.env*`, banco privado, pruebas ni SQL en el runtime. Los metadatos e historial no declaraban secretos.
- Se utilizaron exclusivamente configuración pública ficticia y secretos vacíos, con Gemini deshabilitado. No se probó login autenticado ni funcionamiento remoto de Supabase/Gemini. La imagen `matesimce:docker-smoke` conserva esa configuración ficticia; para usar el proyecto autorizado hay que completar `.env.docker` y construir `matesimce:local` con los comandos anteriores. El contenedor y la red de comprobación se retiraron al terminar.
- Incidencias resueltas: el motor Docker devolvió inicialmente HTTP 500 y después respondió; el primer build detectó una exclusión demasiado amplia de `lib/supabase/`, corregida en `.dockerignore`. Una red interna usada solo en la comprobación no publicó el puerto; la validación HTTP final aprobó con la red normal del Compose entregado.

Referencias: [standalone de Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output), [variables de compilación](https://docs.docker.com/build/building/variables/) y [entorno de ejecución de Compose](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/).
