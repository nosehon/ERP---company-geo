# Operación y handoff

## Estado del piloto

- URL `workers.dev`: pendiente de despliegue autorizado.
- Política Cloudflare Access: pendiente de configurar con el equipo operador.
- ERP de prueba y usuario de solo lectura: pendiente de validación.
- Segunda persona operadora: pendiente de completar el recorrido de handoff.

La allowlist de producción permanece vacía y `ERP_SCHEMA_CONFIRMED=false`.
El Worker debe seguir cerrado hasta completar esos pasos.

## Acceso de operadores

1. Crea una aplicación Cloudflare Access para el Worker y aplica la política al
   hostname protegido, incluidas las rutas de la interfaz y API.
2. Agrega el grupo o los correos aprobados a la política de Access y a
   `INSPECTOR_ALLOWED_GROUPS` o `INSPECTOR_ALLOWED_EMAILS`.
3. Configura el dominio del equipo y el Audience Tag en `wrangler.jsonc`.
4. Haz que cada operador ingrese por Cloudflare Access desde el enlace del
   Worker. La sesión autorizada llega al API; los operadores no reciben la
   credencial ERP.

Antes de publicar, sustituye también los `namespace_id` de ejemplo del binding
de rate limit por identificadores únicos para la cuenta Cloudflare.

La política de Cloudflare Access y la allowlist del Worker deben coincidir.
Una allowlist vacía no autoriza identidades.

## Secreto ERPNext

Usa una credencial individual de ERPNext con permisos de lectura mínimos para
los DocTypes confirmados.

1. Crea o rota la clave desde ERPNext.
2. Actualiza el secreto del entorno:

   ```sh
   bunx wrangler secret put ERP_API_KEY --env production
   ```

3. Ejecuta una consulta autorizada de humo y confirma que solo se usaron
   operaciones HTTP GET.
4. Revoca la clave anterior en ERPNext y registra la rotación sin guardar el
   valor en tickets, archivos ni logs.

El secreto no se comparte con los operadores ni se coloca en `.dev.vars` de
otra persona. Para el entorno local usa una clave sintética o una cuenta de
prueba independiente.

## Límites operativos

- Límite inicial: 30 consultas por identidad cada 60 segundos. El binding de
  Cloudflare es aproximado y no es una cuota global estricta.
- Timeout por lectura ERPNext: 4 segundos; tiempo total de resolución: 9
  segundos.
- Respuesta ERPNext máxima: 256 KiB.
- Resultados: hasta 5 contactos, 10 vehículos de flota y 5 contratos/anexos.
- Todas las lecturas ERPNext son GET. Las respuestas de búsqueda no se guardan
  en caché y llevan `Cache-Control: no-store`.

## Rollback

Lista las versiones desplegadas y vuelve a la versión estable anterior:

```sh
bunx wrangler deployments list --env production
bunx wrangler rollback --env production
```

También puedes elegir la versión anterior desde **Workers & Pages → Worker →
Deployments** en Cloudflare Dashboard. Un rollback activa inmediatamente la
versión escogida; después confirma que Access sigue protegiendo el Worker y
realiza una consulta autorizada de humo. La [guía de rollbacks de
Cloudflare](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
describe ambos métodos.

## Cierre del handoff

Antes del piloto, completa la URL y la política Access de arriba. Un segundo
operador debe verificar acceso, búsqueda móvil, estado de conflicto y retry sin
pedir ni copiar la clave ERPNext. Registra la fecha y resultado de ese recorrido
en este documento.
