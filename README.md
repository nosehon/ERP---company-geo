<<<<<<< HEAD
# ERP Quick Inspector

Aplicación web de consulta de solo lectura para técnicos y soporte. Un Worker
TypeScript con Hono sirve la interfaz y la API; las credenciales ERPNext se usan
solo en el Worker.

## Estado actual

El proyecto incluye búsqueda GPS por IMEI o código, placa, DNI/RUC y cliente,
control de acceso,
límite de consultas, cliente ERPNext de lectura y una interfaz mobile-first. La
integración real permanece cerrada hasta validar los DocTypes, campos, estados,
relaciones y permisos contra el ERP de prueba. El mapeo de
`src/erp/schema.ts` contiene candidatos de la aplicación de referencia; no es
una confirmación del esquema del ERP.

`ERP_SCHEMA_CONFIRMED` está configurado como `false`. No lo cambies hasta
completar la evidencia de [`docs/erpnext-data-contract.md`](docs/erpnext-data-contract.md).
Mientras siga así, la API responde `503 service_not_ready` sin llamar ERPNext.

## Requisitos y comandos

- Bun 1.3.9 o compatible con el lockfile.
- Node.js 22 o superior.

```sh
bun install
bun run typecheck
bun run lint
bun run test
bun run build
```

`bun run build` genera una compilación de prueba en `dist/worker`; no publica el
Worker. Para desarrollo local:

```sh
cp .dev.vars.example .dev.vars
bun run dev
```

`bun run dev` ejecuta el mismo Hono dentro de Bun y consulta el ERP directamente;
esto evita el 503 que puede producir el runtime local `workerd` de Wrangler cuando
el entorno bloquea sus conexiones salientes. El servidor queda enlazado a
`127.0.0.1`. `LOCAL_DEV_AUTH=true` solo simula la
identidad indicada por `LOCAL_DEV_EMAIL` en una petición cuyo host sea loopback
y con `ENVIRONMENT=development`. Esa ruta no funciona en producción. Mantén
`ERP_SCHEMA_CONFIRMED=false` mientras no exista un contrato verificado.
En desarrollo, cada búsqueda muestra al costado las solicitudes ERP y sus
respuestas JSON filtradas por el esquema permitido. Estos datos pueden incluir
información de clientes; el panel no se envía en producción.

`bun run dev:worker` queda disponible para probar específicamente Wrangler, pero
requiere que el runtime local tenga salida de red hacia el ERP. El flujo normal
de desarrollo y las consultas reales usa `bun run dev`.

## Cuentas y administración

La aplicación admite cuentas internas opcionales almacenadas en D1. Las sesiones
usan cookies `HttpOnly`, `Secure` en HTTPS y `SameSite=Strict`; las contraseñas se
guardan con PBKDF2-SHA-256 y nunca se registran en texto plano.

Para habilitarlo en Cloudflare:

```sh
bunx wrangler d1 create erp-quick-inspector-auth
bunx wrangler d1 migrations apply erp-quick-inspector-auth --remote --env production
```

Asigna el grupo de Cloudflare Access que podrá crear la primera cuenta en
`INSPECTOR_ADMIN_GROUPS`. Después, un administrador autenticado crea cuentas con
`POST /api/admin/users` usando `{ "email", "password", "role" }`, donde el rol
es `operator` o `admin`. No existe registro público.

Para hacer una búsqueda real en desarrollo se necesita un endpoint ERP de
prueba con permiso de solo lectura, el esquema confirmado y una API key local.
Guarda la key únicamente en `.dev.vars`, archivo ignorado por Git. No uses la
key del ERP de producción.

Si el ERP de prueba solo expone HTTP, puedes activar temporalmente
`ERP_ALLOW_INSECURE_HTTP=true` únicamente en `.dev.vars` junto con
`ENVIRONMENT=development`. Este interruptor no se acepta en producción; la
configuración desplegada exige HTTPS.

## API

Consulta [`docs/api-contract.md`](docs/api-contract.md). La búsqueda usa
`POST /api/v1/lookups`; IMEI, placa y DNI/RUC nunca se incluyen en la URL. Las
respuestas de API incluyen `Cache-Control: no-store`. `GET /api/health` solo
indica que el Worker responde; no valida la conexión ERP.

Los pasos de enrolamiento, rotación de credenciales, límites operativos y
rollback están en [`docs/operations.md`](docs/operations.md).

## Cloudflare Access y secretos

Antes de publicar:
1. Crea una aplicación Cloudflare Access que proteja el Worker y agrega la
   política de acceso aprobada para técnicos/soporte.
2. Configura `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` y la allowlist de correos o
   grupos en la configuración de despliegue. La allowlist vacía no autoriza a
   ningún usuario.
3. Valida los campos y permisos del ERP de prueba. Después de esa revisión,
   habilita `ERP_SCHEMA_CONFIRMED` y define `ERP_API_URL`.
4. Guarda la credencial del usuario ERP de solo lectura como secreto:

   ```sh
   bunx wrangler secret put ERP_API_KEY --env production
   ```

5. Comprueba la compilación, protección Access y consultas de solo lectura
   antes de ejecutar `bun run deploy`.

No pongas `ERP_API_KEY` en `wrangler.jsonc`, `public/`, parámetros de URL,
respuestas, pruebas capturadas o logs. No guardes identificadores de búsqueda
en almacenamiento del navegador. Rota la credencial desde ERPNext y Cloudflare
si sospechas que fue expuesta.

## Límites conocidos

- No hay almacenamiento ni caché de resultados.
- Los estados de disponibilidad se conservan como `unknown` hasta confirmar los
  campos y valores de GPS, vehículo y anexos. Un vínculo `vehicle_code` sin un
  estado activo reconocido no se presenta como asignación confirmada.
- La cuota del binding de Cloudflare es aproximada y sirve para limitar uso
  rutinario; Cloudflare Access sigue siendo el control de autorización.
- La última compilación mide el Worker minificado, sin assets estáticos, en
  64,500 bytes (62.99 KiB; gzip: 23,193 bytes / 22.65 KiB). El objetivo de 15
  KiB queda excedido; la medición aparece separada de los assets al ejecutar
  `bun run build`. Mantener los controles de seguridad durante la optimización.
