# ERP Quick Inspector

## Plan técnico mejorado

Herramienta web mobile-first para que técnicos y soporte consulten, en modo
solo lectura, el estado actual de GPS, vehículos y clientes en ERPNext desde un
celular o PC.

## 1. Objetivo y resultado esperado

El usuario debe poder introducir un IMEI, una placa o un DNI/RUC y recibir una
respuesta clara en pocos cientos de milisegundos cuando ERPNext esté disponible.
La interfaz debe indicar no solo el estado, sino también **por qué** un recurso
está bloqueado y qué dato permite resolver el conflicto.

La meta de “0 s de espera” se interpreta como una experiencia instantánea:

- render inicial estático desde Cloudflare;
- consulta al ERP únicamente después de una búsqueda válida;
- timeout controlado y mensajes accionables;
- caché breve solo cuando no comprometa la necesidad de datos actuales.

No se debe prometer tiempo real absoluto si la fuente de verdad es una API
remota. El resultado debe mostrar `consultado_en` y, si aplica, `desde_cache`.

## 2. Alcance del MVP

### 2.1 Búsqueda por IMEI

Mostrar:

- IMEI normalizado;
- estado operativo: `Libre`, `Asignado`, `Inactivo`, `No encontrado` o
  `Indeterminado`;
- nombre/código del GPS en ERPNext;
- SIM asociada y número GSM, si existen;
- vehículo o placa vinculada;
- cliente y contrato relacionado, si la relación está disponible;
- `owner`, `modified_by` y `modified` del documento que causa el bloqueo;
- conflicto resumido y acción sugerida.

### 2.2 Búsqueda por placa

Mostrar:

- placa consultada y placa encontrada;
- marca, modelo, tipo y año, si existen;
- chasis/VIN;
- código del vehículo en ERPNext;
- GPS/IMEI instalado;
- estado del vehículo y del GPS;
- cliente, contrato y último editor cuando estén vinculados;
- historial local disponible, sin mezclarlo con datos que no provengan de
  ERPNext sin indicarlo.

### 2.3 Búsqueda por DNI/RUC

Mostrar:

- tipo y número de documento enmascarado cuando no sea necesario mostrarlo
  completo;
- código, razón social/nombre y estado del cliente;
- contactos registrados: nombre, teléfono y correo según permisos;
- flota asociada: placa, vehículo, IMEI y estado;
- contratos asociados, preferiblemente resumidos y paginados.

El MVP debe limitar la cantidad de resultados para evitar respuestas pesadas.
La búsqueda por documento no debe devolver campos financieros, credenciales,
direcciones completas u otros datos que no sean necesarios para soporte.

## 3. Decisiones que deben cerrarse antes de programar

### 3.1 Contrato real de ERPNext

No fijar nombres de campos únicamente por el nombre comercial. Validar en el
ERP de prueba:

| Necesidad | DocType candidato | Campos a confirmar |
| --- | --- | --- |
| GPS por IMEI | `GPS V2` | `name`, `imei`, `sim_card_id`, `gsm_number`, `vehicle_code`, estado |
| Vehículo por placa | `Vehiculo V2` | `name`, placa, marca, modelo, chasis/VIN, GPS, estado |
| Cliente | `Customer` | `name`, DNI/RUC, nombre, estado, grupo |
| Contactos | `Contact` u otro DocType | vínculo al cliente, nombre, teléfono, email |
| Contrato | `ContratoV2` | cliente, estado, `owner`, `modified_by`, `modified` |
| Relación vehículo-contrato | anexo/tabla hija | nombre del padre, vehículo, placa, estado |

El sistema existente de referencia ya consulta `GPS V2`, `Vehiculo V2`,
`Customer` y `ContratoV2`, y utiliza `modified_by`/`modified` para diagnósticos.
Eso sirve como punto de partida, pero el Inspector debe confirmar la estructura
actual mediante respuestas reales de ERPNext antes de congelar el contrato.

### 3.2 Relación entre documentos

Definir una estrategia explícita para cuando una consulta requiera varios
requests:

1. buscar el recurso principal;
2. resolver el vínculo directo al vehículo, cliente o GPS;
3. buscar el contrato/anexo solo si hace falta mostrar el conflicto;
4. devolver una respuesta parcial si una consulta secundaria falla.

No hacer consultas indiscriminadas con `fields=["*"]`. Usar listas blancas de
campos y `limit_page_length` bajo.

### 3.3 Autenticación del usuario

`ERP_API_KEY` protegida en Cloudflare Secret evita exponer la llave del ERP,
pero no autentica al usuario final. Antes de producción se debe elegir una de
estas opciones:

- SSO/OIDC delante del Worker, recomendado si ya existe un proveedor de
  identidad;
- Cloudflare Access protegiendo la ruta del Worker;
- sesión propia con usuarios, roles y cookies `HttpOnly`, solo si se necesita
  una pantalla de login independiente.

El MVP local puede usar un secreto de acceso de operador, pero no debe ser el
diseño final si habrá varios técnicos o soporte con diferentes permisos.

## 4. Arquitectura propuesta

```text
Navegador móvil/PC
        |
        | HTTPS + autenticación de usuario
        v
Cloudflare Worker + Hono
  - validación y normalización de entrada
  - autorización / rate limit
  - consultas allowlist de solo lectura
  - normalización de respuestas
        |
        | Authorization: token ERP_API_KEY
        v
ERPNext / Frappe REST API
  /api/resource/<DocType>
```

Componentes:

- TypeScript estricto;
- Hono para routing y middleware;
- frontend estático mínimo, sin framework pesado en el MVP;
- `wrangler dev` para desarrollo local;
- Cloudflare Secrets para `ERP_API_KEY` y valores sensibles;
- `ERP_API_URL` como variable no secreta validada por allowlist;
- `Cache API` o KV únicamente para caché corto y deliberado, no como fuente de
  verdad;
- logs estructurados sin IMEI completo, DNI/RUC completo ni tokens.

El objetivo de menos de 15 KB debe medirse sobre el bundle comprimido del
Worker y documentarse. No debe forzar a eliminar validaciones, autenticación,
timeouts o mensajes de error necesarios.

## 5. API del Worker

Propuesta de endpoints internos:

```text
GET /api/health
GET /api/search/imei?value=...
GET /api/search/plate?value=...
GET /api/search/document?type=DNI|RUC&value=...
```

Características del contrato:

- respuesta JSON estable y versionable (`/api/v1/...` si habrá clientes
  externos);
- `400` para entrada inválida;
- `401/403` para usuario no autenticado o sin permiso;
- `404` cuando no haya coincidencias;
- `429` al exceder rate limit;
- `502` cuando ERPNext no responda;
- `504` cuando se alcance el timeout;
- `200` con `status: "partial"` si el recurso principal existe pero una
  relación secundaria no pudo resolverse.

Ejemplo de respuesta normalizada:

```json
{
  "query": { "type": "imei", "value": "123456789012345" },
  "status": "assigned",
  "consulted_at": "2026-10-25T12:00:00Z",
  "from_cache": false,
  "resource": {
    "erp_name": "GPS-0001",
    "imei": "123456789012345",
    "sim": { "id": "SIM-001", "gsm": "999999999" },
    "vehicle": { "erp_name": "VEH-0001", "plate": "ABC-123" },
    "customer": { "erp_name": "CUST-0001", "display_name": "Cliente" },
    "contract": { "name": "CTO-0001", "status": "Activo" }
  },
  "audit": {
    "owner": "usuario-creador@dominio",
    "modified_by": "usuario-editor@dominio",
    "modified": "2026-10-25 11:45:00"
  },
  "conflict": null
}
```

No devolver la respuesta cruda de Frappe al navegador. El Worker debe
normalizarla y eliminar campos no autorizados.

## 6. Reglas de estado y semáforo

El color nunca debe depender solo de un campo ambiguo. Calcular el estado con
reglas explícitas y conservar el valor original del ERP para diagnóstico:

| Estado visual | Condición mínima | Acción mostrada |
| --- | --- | --- |
| Verde | GPS encontrado, sin vehículo/contrato activo y estado habilitado | Listo para asignar |
| Rojo | GPS vinculado a vehículo, contrato o estado bloqueado | Ver conflicto |
| Amarillo | Datos incompletos, relación inconsistente o respuesta parcial | Revisar ERP |
| Gris | No encontrado o sin datos suficientes | Validar IMEI/placa/documento |

El mensaje de conflicto debe incluir el identificador del documento, contrato,
último editor y fecha de modificación solo cuando esos datos estén disponibles.
No convertir “no encontrado” en “libre”: son estados diferentes.

## 7. Seguridad y privacidad

- Nunca enviar `ERP_API_KEY` al cliente ni incluirla en variables públicas del
  frontend.
- Usar `Authorization: token <key>` únicamente en requests del Worker a ERPNext.
- Configurar `ERP_API_URL` con allowlist para evitar SSRF por URL manipulada.
- Validar tipo, longitud y caracteres antes de construir filtros de Frappe.
- Construir query parameters con `URLSearchParams`; no concatenar entrada sin
  codificar.
- Permitir solo DocTypes, campos y operadores definidos en código.
- Aplicar timeout, límite de tamaño de respuesta y rate limit por identidad/IP.
- No registrar documentos completos, tokens, DNI/RUC completo o IMEI completo.
- Configurar `Cache-Control: no-store` para respuestas con datos personales,
  salvo que se apruebe explícitamente una política de caché.
- CORS restringido al dominio del Inspector; no usar `*` en producción.
- Añadir headers de seguridad: CSP, `X-Content-Type-Options`, `Referrer-Policy`
  y protección contra framing.
- El token ERP debe tener permisos de lectura mínimos sobre los DocTypes
  requeridos; nunca usar una credencial administrativa.
- Definir retención y acceso a logs, especialmente para consultas de DNI/RUC.

## 8. Rendimiento y disponibilidad

- Una consulta principal debe intentar resolverse con el menor número posible
  de requests al ERP.
- Paralelizar consultas independientes solo después de validar que no se
  excedan límites del ERP.
- Timeout recomendado inicial: 3–5 segundos por request al ERP.
- No reintentar automáticamente requests de lectura más de una vez; usar
  backoff breve y solo para errores transitorios.
- Mostrar skeleton/loading inmediato y un error útil si ERPNext está caído.
- Caché opcional de 5–15 segundos para consultas repetitivas de soporte,
  siempre marcada con hora de consulta. Para IMEI asignado o conflictos activos,
  la opción recomendada inicial es `no-store`.
- Medir p50/p95 del Worker, tiempo de ERPNext, tasa de errores y tamaño de
  respuesta.

## 9. UX mobile-first

Pantalla inicial:

1. selector de criterio: IMEI, Placa, DNI/RUC;
2. input con teclado apropiado y ejemplo visible;
3. botón Buscar y envío con Enter;
4. última búsqueda local no sensible, opcional;
5. estado de conexión y hora de consulta.

Pantalla de resultado:

- semáforo grande con texto, no solo color;
- dato principal arriba: IMEI/placa/documento;
- tarjetas colapsables: GPS, vehículo, cliente, contrato y auditoría;
- botón “Ver conflicto” con explicación concreta;
- botón “Nueva búsqueda” siempre visible;
- manejo de texto largo y datos faltantes;
- accesibilidad: contraste AA, foco visible, labels, navegación por teclado y
  `aria-live` para resultados.

No mostrar una tabla horizontal como interfaz principal en móvil. La tabla puede
usarse solo para flotas de varios vehículos en pantallas grandes.

## 10. Observabilidad y auditoría

Cada consulta debe tener un `request_id` y registrar únicamente:

- criterio (`imei`, `plate`, `document`);
- resultado (`found`, `not_found`, `partial`, `erp_error`);
- latencia total y latencia de ERPNext;
- código HTTP;
- identidad o rol anonimizado del operador;
- timestamp.

No registrar valores completos de búsqueda. Para soporte, permitir un hash
truncado o una versión enmascarada que ayude a correlacionar incidentes.

Alertas iniciales:

- error rate del ERP superior al umbral acordado;
- p95 por encima del objetivo;
- aumento de respuestas `partial`;
- respuestas `401/403` anómalas;
- rate limit activado repetidamente.

## 11. Pruebas y criterios de aceptación

### Unitarias

- normalización de IMEI, placa y DNI/RUC;
- validación de longitudes y caracteres;
- construcción segura de filtros y URL encoding;
- clasificación de estados y conflictos;
- normalización de respuestas con campos ausentes;
- redacción de datos sensibles en logs;
- no exposición de secretos en bundles o respuestas.

### Integración

- ERP devuelve GPS libre;
- ERP devuelve GPS asignado a una placa;
- IMEI inexistente;
- placa con vehículo sin GPS;
- cliente con varios contactos y vehículos;
- contrato/anexo con `modified_by` disponible;
- relación secundaria devuelve error y la respuesta queda `partial`;
- ERP responde 401, 404, 429, 500 y timeout.

### E2E

- búsqueda completa desde viewport móvil;
- semáforo accesible por texto;
- usuario no autorizado no puede consultar;
- API key nunca aparece en HTML, JavaScript, Network response ni logs;
- doble clic o refresh no genera escrituras en ERPNext.

### Criterios de aceptación del MVP

- 100% de endpoints de producción son de lectura;
- ningún secreto aparece en el navegador;
- p95 del Worker se mide y se fija un objetivo tras observar ERPNext real;
- todas las respuestas tienen estados explícitos, incluidos `partial` y
  `not_found`;
- se puede explicar un bloqueo por IMEI/placa con contrato y último editor
  cuando ERPNext provee esa relación;
- `npm run typecheck`, tests, lint y build pasan;
- bundle del Worker medido y documentado;
- despliegue reproducible con Wrangler y secrets configurados.

## 12. Plan de implementación por fases

### Fase 0 — Descubrimiento y contrato

1. Confirmar URL, ambiente de ERPNext y DocTypes/campos reales.
2. Crear un usuario/token de lectura mínima.
3. Capturar ejemplos anonimizados de respuestas para las tres búsquedas.
4. Definir roles de usuario, política de datos personales y retención de logs.
5. Acordar objetivos de latencia y límite de consultas.

### Fase 1 — Worker mínimo seguro

1. Inicializar TypeScript + Hono + Wrangler.
2. Añadir configuración tipada y validación de variables.
3. Implementar middleware de autenticación, rate limit y error handling.
4. Implementar cliente ERPNext de solo lectura con timeout y campos allowlist.
5. Implementar `/api/health` y el adaptador de respuesta.

### Fase 2 — Consultas del MVP

1. Consulta por IMEI y clasificación libre/asignado.
2. Consulta por placa y resolución del GPS.
3. Consulta por DNI/RUC con contactos y flota paginada.
4. Resolución opcional de contrato/anexo y metadatos de auditoría.
5. Tests unitarios e integración con fixtures anonimizados.

### Fase 3 — Interfaz y experiencia móvil

1. Shell estático mobile-first.
2. Formularios por criterio y estados de loading/error.
3. Semáforo textual y visual.
4. Detalle de conflicto y datos faltantes.
5. Accesibilidad, responsive y E2E.

### Fase 4 — Operación y despliegue

1. Configurar secrets separados por ambiente.
2. Configurar Cloudflare Access/SSO o el mecanismo de identidad elegido.
3. Crear pipeline de typecheck, lint, tests y build.
4. Probar con `wrangler dev` contra un ERP de prueba.
5. Publicar con `wrangler deploy` en un entorno controlado.
6. Revisar logs, métricas, permisos y bundle antes de compartir la URL.

## 13. Comandos y configuración esperados

Variables no secretas:

```env
ERP_API_URL=https://erp.example.com
APP_ENV=development
ALLOWED_ORIGIN=http://localhost:8787
```

Secretos:

```bash
wrangler secret put ERP_API_KEY
wrangler secret put INSPECTOR_ACCESS_SECRET
```

Flujo local sugerido:

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
wrangler dev
```

Publicación:

```bash
wrangler deploy
```

El nombre final del script puede ajustarse al `package.json`; no se debe
publicar antes de comprobar autenticación, permisos del token y ausencia de
secretos en el bundle.

## 14. Fuera de alcance inicial

- editar GPS, vehículos, clientes o contratos;
- liberar o reasignar dispositivos desde el Inspector;
- ejecutar métodos personalizados de ERPNext;
- sincronizar datos hacia otros sistemas;
- mantener una base local como copia completa del ERP;
- búsquedas masivas sin paginación ni autorización adicional;
- reemplazar el ERP como fuente de verdad.

Estas funciones pueden evaluarse después, pero requieren un modelo de permisos,
auditoría, idempotencia y aprobación operativa mucho más estricto.

## Recomendación final

Empezar con un MVP de **solo lectura, autenticado y con contrato de datos
cerrado** para IMEI y placa. Agregar DNI/RUC después de aprobar el tratamiento
de datos personales y confirmar la relación de contactos/flota en ERPNext. La
prioridad no debe ser lograr un bundle pequeño a cualquier costo, sino que cada
resultado sea confiable, explicable y seguro para el técnico que está tomando
una decisión en campo.
