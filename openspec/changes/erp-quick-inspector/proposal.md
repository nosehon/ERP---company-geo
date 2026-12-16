# Proposal

## Why

Técnicos y soporte necesitan comprobar desde campo si un GPS, vehículo o cliente está libre, asignado o bloqueado en ERPNext. Hoy deben reunir esa información navegando el ERP o consultando a otras personas, lo que retrasa la atención y dificulta identificar el documento y usuario que originan un conflicto.

## What Changes

- Crear un Inspector web rápido y adaptable a móvil para consultar recursos de ERPNext por IMEI, placa y DNI/RUC.
- Mostrar el estado operativo y las relaciones útiles para resolver el caso: SIM, vehículo, cliente, contrato, contactos y último usuario que modificó el documento, cuando esos datos existan en ERPNext.
- Explicar conflictos con un estado visual acompañado de texto, el documento relacionado y la fecha de consulta; diferenciar datos incompletos, errores de ERP y resultados no encontrados de un recurso libre.
- Proteger las consultas con autenticación de usuario y limitar la credencial de ERPNext a un secreto del servidor.
- Mantener la herramienta en modo de solo lectura y devolver datos normalizados, con límites de resultados y manejo explícito de respuestas parciales.

## Capabilities

### New Capabilities

- `erp-resource-lookup`: búsqueda y lectura normalizada de GPS, vehículos y clientes en ERPNext mediante IMEI, placa o DNI/RUC.
- `inspection-access`: acceso autenticado y autorizado a consultas del Inspector, con protección de credenciales y límites de uso.
- `quick-inspector-interface`: interfaz mobile-first que presenta resultados, frescura, estados y conflictos de forma comprensible y accesible.

### Modified Capabilities

Ninguna. No hay especificaciones publicadas en este workspace.

## Impact

- Aplicación nueva TypeScript con Hono sobre Cloudflare Workers, interfaz web estática y configuración de Wrangler.
- API de lectura del Inspector para los tres criterios de búsqueda; no se añaden endpoints de escritura ni cambios a ERPNext.
- Integración REST con ERPNext. Se deben confirmar DocTypes, campos y vínculos reales antes de cerrar el contrato de datos.
- Cloudflare Access/SSO u otro mecanismo aprobado para autenticar usuarios; `ERP_API_KEY` permanece como secreto del Worker.
- No se requiere base de datos ni migraciones para el MVP. El uso de caché se decide por tipo de consulta y no debe presentar datos desactualizados como actuales.
- Sin cambios en Remote Logistic ni en los flujos existentes de órdenes, inventario o instalaciones.
