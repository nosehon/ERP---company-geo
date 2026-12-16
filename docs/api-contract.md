# Contrato de API

## Consulta

`POST /api/v1/lookups`

Requiere una identidad de Cloudflare Access autorizada. Envía JSON con un solo
criterio:

```json
{ "type": "imei", "value": "000000000000001" }
```

La búsqueda unificada `gps` acepta tanto el IMEI como el código ERP (`name`):

```json
{ "type": "gps", "value": "866557086578491" }
```

```json
{ "type": "gps", "value": "GPS2-00093819" }
```

Los tipos anteriores `imei` y `gps_code` se mantienen por compatibilidad.
La búsqueda unificada de clientes usa un solo tipo `client` y acepta DNI, RUC,
`CLI-xxxx`, nombre o usuario/correo:

```json
{ "type": "client", "value": "CLI-00038929" }
```

```json
{ "type": "plate", "value": "ABC-123" }
```

```json
{ "type": "document", "documentType": "DNI", "value": "00000000" }
```

Para RUC, `documentType` es `RUC` y el valor debe contener 11 dígitos. Los
documentos se conservan como texto para no perder ceros iniciales.

## Respuesta normalizada

```json
{
  "status": "assigned",
  "consulted_at": "2026-10-25T12:00:00.000Z",
  "from_cache": false,
  "resource": {
    "type": "gps",
    "imei": "000000000000001",
    "sim": null,
    "vehicle": { "plate": "ABC-123" },
    "previous_vehicle": null,
    "previous_assignment": null,
    "audit": { "modified_by": "tecnico-sintetico" },
    "contracts": [],
    "annexes": []
  },
  "conflicts": [
    {
      "type": "vehicle_assignment",
      "active": true,
      "vehicle_code": "VEH-SYN-001"
    }
  ],
  "warnings": [],
  "request_id": "identificador-generado-por-el-worker"
}
```

`resource` contiene solo campos normalizados y permitidos para esa búsqueda.
Las relaciones secundarias se limitan; la búsqueda por DNI/RUC incluye hasta
cinco contratos/anexos distribuidos entre los vehículos de la flota. Cuando el
límite se alcanza, la respuesta indica `truncated`. `warnings` contiene códigos
estables, no mensajes crudos de ERPNext. `request_id` permite correlacionar la
consulta sin registrar el valor buscado.

Al consultar una placa, cada IMEI asociado incluye el valor original, el valor
normalizado quitando espacios, la cantidad de dígitos, la validación del formato
(14 a 16 dígitos) y el resultado de compararlo con el registro GPS de ERPNext.
Los espacios se señalan como problema de formato aunque la coincidencia
normalizada sea correcta. `imei_recommendation` propone la corrección apropiada
en la tabla `tb_gps` del vehículo; cuando el dato no coincide, recomienda
confirmar el GPS físico antes de modificarlo.

Al consultar un GPS directamente también se muestra el conteo y validación del
IMEI. Si el GPS está libre y el IMEI es válido, la interfaz confirma que está
libre y que no requiere corrección; si el formato es incorrecto, indica revisar
la etiqueta del equipo y corregir el campo IMEI en ERPNext.

Cuando ERP confirma `assigned=0`, se consulta `Version` por el código del GPS.
La consulta se limita a 20 versiones para ajustarse al límite de página habitual
de ERPNext.
Si el historial registra el cambio `assigned: 1 -> 0`, `previous_assignment`
devuelve la fecha/hora, el usuario (`owner`) y el código del vehículo liberado.
El vehículo se presenta como referencia histórica, nunca como asignación
vigente. Si la consulta de historial falla, se devuelve
`gps_history_lookup_failed` y se conserva la indicación de GPS libre; el evento
de liberación simplemente no estará disponible.

## Estados

| Estado        | Significado                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `available`   | ERP confirmó un GPS habilitado sin un vínculo de vehículo ni asignación activa conocida.                        |
| `assigned`    | ERP confirmó un vehículo activo con el GPS instalado o un anexo activo cuyo contrato padre también está activo. |
| `inactive`    | ERP devolvió un estado configurado como inactivo.                                                               |
| `found`       | Cliente encontrado; no representa disponibilidad del cliente.                                                   |
| `unknown`     | Registro encontrado, pero ERP no confirma un estado operativo conocido.                                         |
| `not_found`   | La consulta primaria terminó bien y devolvió cero coincidencias.                                                |
| `partial`     | Existe el recurso primario y al menos una relación no pudo resolverse o está incompleta.                        |
| `unavailable` | Reservado para errores normalizados de integración. Las fallas HTTP de la ruta se expresan como errores HTTP.   |

La ausencia de una relación por sí sola nunca produce `available`. Los estados
exactos solo se activarán después de verificar los campos y valores del ERP de
prueba. Un `vehicle_code` con estado no reconocido se conserva en `conflicts`
con `active: false`, añade `vehicle_assignment_state_unconfirmed` y produce
`unknown` (o `partial` si faltan otros datos). Cada resultado exitoso indica
la hora de consulta y `from_cache: false`.

## Errores HTTP

El cuerpo usa `{ "error": { "code": "...", "message": "..." }, "request_id": "..." }`.

| HTTP  | Código                                  | Significado                                                     |
| ----- | --------------------------------------- | --------------------------------------------------------------- |
| `400` | `invalid_input`                         | JSON, criterio o formato no válido.                             |
| `401` | `unauthorized`                          | Falta una aserción Access válida.                               |
| `403` | `forbidden`                             | La identidad no figura en la allowlist.                         |
| `413` | `request_too_large`                     | El cuerpo supera 2 KiB.                                         |
| `429` | `rate_limited`                          | Se alcanzó el límite de consultas.                              |
| `502` | `erp_auth_failed`                       | ERP rechazó la credencial del Worker.                           |
| `503` | `service_not_ready` / `erp_unavailable` | Esquema sin confirmar o integración temporalmente indisponible. |
| `404` | `not_found`                             | Ruta API inexistente.                                           |

Todas las respuestas de `/api/*` llevan `Cache-Control: no-store`. Los errores
del ERP no incluyen cuerpo, URL de consulta ni valor de autorización.

## Salud

`GET /api/health` devuelve `{"status":"ok"}` para indicar que el Worker
responde. No consulta ERPNext y no debe usarse como prueba de disponibilidad ERP.
