# Contrato de lectura ERPNext

## Estado

**Pendiente de confirmación contra el ERP de prueba.** Este documento separa lo
observado en el código del proyecto de referencia de las relaciones que todavía
necesitan validación en ERPNext. Los ejemplos de `test/fixtures` son sintéticos;
no son respuestas capturadas del ERP.

No configurar `ERP_SCHEMA_CONFIRMED=true` ni habilitar consultas reales hasta
confirmar los campos marcados como pendientes con una credencial de solo lectura.
No guardar API keys, respuestas con DNI/RUC reales ni IMEI reales en este archivo.

## Evidencia de lectura verificada

El 25 de octubre de 2026 se ejecutó una prueba GET contra el ERP de desarrollo
configurado en Remote Logistic, usando la credencial fuera del repositorio y
una salida enmascarada. Se verificó lo siguiente:

- Los IMEI devueltos tienen 15 dígitos.
- `GPS V2.assigned=1` representa un GPS asignado y `assigned=0` representa uno
  libre. El primer caso devolvió `vehicle_code`, SIM, placa y auditoría; el
  segundo conservó un `vehicle_code` histórico sin producir conflicto activo.
- `Vehiculo V2` devuelve la tabla hija `tb_gps` mediante lectura del documento.
- Los IMEI de `tb_gps` se comparan tras eliminar espacios y se validan en el
  servidor por cantidad de dígitos (14 a 16, según la regla de búsqueda ya
  existente). Si hay código GPS, se coteja con `GPS V2`; los errores de formato
  y una discrepancia con el registro GPS quedan visibles en la respuesta junto
  con una recomendación para corregir la fila `tb_gps`. Las discrepancias
  instruyen confirmar primero el GPS físico, no asumir ni inventar datos.
- `Anexo Contrato` requiere `parent=ContratoV2`; el contrato padre puede
  resolverse por `parent` y sus datos de estado/auditoría están disponibles.
- `Version` puede consultarse por `docname` con `owner`, `creation` y `data`;
  el campo `data` contiene los cambios versionados como JSON serializado. Para
  un GPS libre se reconoce una liberación cuando `changed` registra
  `assigned: 1 -> 0`.
- El adaptador de este proyecto produjo `assigned` para el caso activo y
  `available` para el caso libre. No se realizó ninguna operación POST, PUT o
  DELETE.

La URL observada en ese entorno usa HTTP remoto, por lo que no se habilita en
la configuración del Worker: el cliente de producción exige HTTPS fuera de
localhost. Se debe proporcionar un endpoint HTTPS antes de activar la
integración real.

## Candidatos observados en Remote Logistic

| Uso | DocType candidato | Campos observados en la referencia | Confirmación pendiente |
| --- | --- | --- | --- |
| GPS por IMEI | GPS V2 | name, imei, assigned, sim_card_id, gsm_number, vehicle_code, vehicle_plate, owner, modified_by, modified | Confirmar valores de la bandera assigned; el código de vehículo puede quedar histórico |
| Vehículo por placa/cliente | Vehiculo V2 | name, plate, customer_code, origin_code, brand, model, year, tb_gps, tb_accesories | Campo real del chasis y estado operativo del vehículo |
| GPS dentro del vehículo | tabla hija en `Vehiculo V2` | `gps_code`, `gps_imei` | Doctype/campo padre y reglas para varias filas históricas |
| Cliente | `Customer` | `name`, `customer_code`, `business_name`, `customer_name`, `document_type` | Tipo y formato de DNI/RUC y estado del cliente |
| Contactos | `Contact` y `Dynamic Link` | `customer_code`, `name`, `first_name`, `is_primary_contact`, `tb_number.contact_number`, `tb_email.contact_email`, `link_doctype`, `link_name`, `parenttype`, `parent` | Permisos, orden y campos mínimos permitidos |
| Anexo de contrato | `Anexo Contrato` | `name`, `parent`, `vehicle_code`, `vehicle_plate`, `vehicle_status`, `service_code`, `service_name`, `vehicle_brand`, `vehicle_model`, `vehicle_year`, `vehicle_type` | Estados que cuentan como activos y vínculo exacto al vehículo |
| Contrato | `ContratoV2` | `name`, `contract_status`, `business_name`, `start_date`, `end_date`, `owner`, `modified_by`, `modified` | Estados activos/cancelados y campos permitidos |
| Historial | `Version` | `docname`, `owner`, `creation`, `data` | Confirmar permisos y formato del historial en cada entorno |

Estos nombres proceden de consultas de lectura existentes en
`Remote Logistic/app/services/revisions/erp_lookup.rb`,
`Remote Logistic/app/services/monitoring/vehicle_lookup.rb` y
`Remote Logistic/app/models/client/from_erp.rb`. Son evidencia de uso en esa
aplicación, no una garantía de que todos los entornos ERPNext tengan el mismo
esquema.

## Reglas de consulta previstas

- Consultar por igualdad usando filtros codificados como parámetros de Frappe.
  Los anexos de flota se consultan por cliente y vehículo en lecturas acotadas,
  según el [contrato REST de Frappe](https://docs.frappe.io/framework/user/en/api/rest).
- Pedir solo los campos de la lista confirmada; nunca usar fields=["*"]. Para
  Anexo Contrato, enviar también parent=ContratoV2 porque es una tabla hija de
  Frappe.
- Limitar coincidencias primarias a dos para detectar duplicados y limitar
  contactos/vehículos a diez y diez, respectivamente. La flota incluye como
  máximo cinco anexos/contratos asociados.
- Para resolver la flota, filtrar `Vehiculo V2.customer_code` por `Customer.name`
  (código `CLI`); `Customer.customer_code` contiene el DNI/RUC y no es el
  identificador del vínculo de vehículo. Resolver el anexo usando
  `parent=Vehiculo V2.origin_code` y `vehicle_plate=Vehiculo V2.plate`, con
  `vehicle_code` como alternativa cuando falten esos datos.
- Buscar contactos por `Contact.customer_code = Customer.name` y combinar esos
  resultados con los vínculos `Dynamic Link`; ese campo contiene el código
  interno del cliente, no su DNI/RUC. Solicitar solo campos simples en la lista
  y abrir cada contacto por `name` para leer sus tablas hijas. Así se incluyen
  contactos sin vínculo dinámico. Los nombres de contacto pueden estar vacíos,
  por lo que el código del registro sigue siendo un identificador visible.
- Tratar respuestas HTTP fallidas o JSON inválido como error de integración,
  nunca como “no encontrado”.
- Consultar `Version` solo para GPS que ERP marca como libre; interpretar en el
  servidor los cambios `assigned: 1 -> 0` y devolver únicamente fecha, usuario
  y código del vehículo anterior, sin exponer el JSON crudo de auditoría. La
  lista se limita a 20 versiones por consulta.
- Devolver `available` solo si el ERP confirma que el GPS está habilitado y no
  tiene asignación activa a vehículo/contrato. Sin el campo/estado confirmado,
  el resultado debe ser `unknown` o `partial`.

## Normalización de entradas

| Criterio | Normalización | Longitud/formato |
| --- | --- | --- |
| IMEI | Quitar espacios al inicio, final e internos; conservar dígitos. | 14 a 16 dígitos. |
| Placa | Quitar espacios y convertir letras ASCII a mayúsculas. | 1 a 17 caracteres `A-Z`, `0-9` o guion. |
| DNI | Conservar como texto, incluidos ceros iniciales. | Exactamente 8 dígitos. |
| RUC | Conservar como texto, incluidos ceros iniciales. | Exactamente 11 dígitos. |

El cuerpo JSON tiene un límite de 2 KiB. Valores vacíos, campos desconocidos,
longitudes excedidas y caracteres no permitidos se rechazan antes de llamar al
ERP.

## Significado de estados normalizados

- `available`: solo tras confirmar en ERP un GPS habilitado y sin vínculo activo.
- `assigned`: el ERP confirma un vehículo activo con una fila GPS que coincide
  con el IMEI/código consultado, o un anexo activo cuyo contrato padre también
  está activo. Un `vehicle_code` aislado no basta; si el estado no está
  reconocido, se devuelve `unknown` con
  `vehicle_assignment_state_unconfirmed`.
- `inactive`: el estado ERP coincide con uno de los valores inactivos confirmados.
- `unknown`: existe el recurso, pero los campos/valores no permiten concluir su
  condición.
- `not_found`: consulta primaria exitosa con cero resultados.
- `partial`: existe el recurso primario y una relación secundaria falló,
  quedó ambigua o no pudo validarse.
- `unavailable`: error de integración; nunca equivale a libre o no encontrado.

La clasificación de disponibilidad permanece en `unknown` mientras no se
confirmen los campos y valores activos/inactivos de GPS, vehículo y anexo. Un
vínculo faltante, por sí solo, no demuestra que un GPS esté libre; un vínculo
presente con estado desconocido tampoco demuestra que la asignación siga activa.
Cuando `assigned=0` está confirmado, un `vehicle_code` histórico se muestra
como dato diagnóstico del registro y no como conflicto activo.

## Fixtures sintéticos

`test/fixtures/responses.ts` contiene registros inventados para GPS libre,
asignado, inactivo y con estado desconocido; vehículo, cliente, contacto,
respuesta vacía y errores sintéticos de ERPNext (401, 500 y JSON inválido). Los
identificadores usan ceros y sufijos `SYN`; los correos usan el dominio reservado
`.invalid`. Las pruebas cargan estos valores, filtran los campos permitidos y
comprueban que los campos privados o cuerpos de error no llegan a la respuesta.

## Datos que faltan para cerrar el contrato

1. Respuestas JSON anonimizadas de una búsqueda de GPS libre y otra asignada.
2. Documento de vehículo con la tabla hija GPS y el vínculo al cliente.
3. Cliente y vínculos `Dynamic Link`/contactos, con valores ficticios.
4. Anexo/contrato activos e inactivos, incluidos los valores exactos de estado.
5. Campo de chasis, permisos de lectura del token y límites de respuesta.
