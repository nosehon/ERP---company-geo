const form = document.querySelector("#lookup-form");
const typeSelect = document.querySelector("#lookup-type");
const valueInput = document.querySelector("#lookup-value");
const valueLabel = document.querySelector("#value-label");
const submitButton = document.querySelector("#submit-button");
const results = document.querySelector("#results");
const emptyState = document.querySelector("#empty-state");

const fieldLabels = {
  type: "Tipo",
  name: "Código",
  imei: "IMEI",
  sim: "SIM",
  gsm: "Número de línea",
  status: "Estado ERP",
  vehicle: "Vehículo vinculado",
  vehicle_code: "Código de vehículo",
  vehicle_plate: "Placa",
  origin_code: "Contrato origen",
  active: "Asignación confirmada",
  plate: "Placa",
  chassis: "Chasis",
  brand: "Marca",
  model: "Modelo",
  year: "Año",
  customer: "Cliente",
  customer_code: "Código de cliente",
  business_name: "Razón social",
  business_name_ge: "Razón social grupo empresarial",
  business_group: "Grupo empresarial",
  display_name: "Cliente",
  username: "Usuario del cliente",
  query: "Búsqueda",
  matches: "Coincidencias",
  document: "Documento",
  document_type: "Tipo de documento",
  contacts: "Contactos",
  first_name: "Nombre",
  primary: "Contacto principal",
  phones: "Teléfonos",
  emails: "Correos",
  vehicles: "Vehículos",
  installed_gps: "GPS instalado",
  code: "Código GPS",
  contracts: "Contratos y anexos",
  annexes: "Anexos del vehículo",
  service_code: "Código de servicio",
  service_name: "Servicio",
  start_date: "Inicio",
  end_date: "Fin",
  modified_by: "Última edición por",
  modified: "Última modificación",
  owner: "Propietario del registro",
  changed_at: "Fecha y hora",
  changed_by: "Liberado por",
  stored_imei: "IMEI guardado en el vehículo",
  normalized_imei: "IMEI normalizado",
  imei_digit_count: "Cantidad de dígitos",
  imei_format_valid: "Formato de IMEI válido",
  imei_issues: "Observaciones del IMEI",
  imei_check: "Validación con ERP",
  imei_recommendation: "Qué hacer",
  audit: "Auditoría ERP",
  parent: "Contrato",
  customer_managements: "Gestiones Cliente",
  customer_document: "Documento del cliente",
  customer_document_type: "Tipo de documento",
  customer_name: "Nombre del cliente",
  customer_user: "Usuario del cliente",
  endpoint_origin: "Origen",
  is_redsatel_customer: "Cliente Redsatel",
  business_code: "Código del grupo empresarial",
  business_document: "Documento del grupo",
  business_user: "Usuario del grupo",
  primary_contact_name: "Contacto principal",
  primary_contact_number: "Teléfono principal",
  last_modification_time: "Última modificación",
  service: "Servicio",
  synchronized: "Sincronizado",
  contract_code: "Contrato",
  contract_guarantee: "Garantía",
  contract_start_date: "Inicio",
  contract_end_date: "Fin",
  gps_code: "Código GPS",
  gps_imei: "IMEI",
  vehicle_status: "Estado del vehículo",
};

const statusLabels = {
  available: "Libre / listo",
  assigned: "Asignado / bloqueado",
  inactive: "Inactivo",
  found: "Encontrado",
  unknown: "Estado por confirmar",
  not_found: "Sin resultados",
  partial: "Datos parciales",
  unavailable: "ERP temporalmente no disponible",
};

const warningLabels = {
  customer_lookup_failed: "No se pudo resolver el cliente relacionado.",
  annex_lookup_failed: "No se pudieron consultar los anexos del vehículo.",
  contract_lookup_failed:
    "No se pudieron consultar los contratos relacionados.",
  contract_not_resolved: "Un anexo no tiene un contrato relacionado.",
  contract_parent_missing: "Falta el contrato padre de un anexo.",
  duplicate_contract_records: "ERPNext devolvió contratos duplicados.",
  contracts_truncated: "Se muestran solo los primeros contratos.",
  contacts_lookup_failed: "No se pudieron consultar los contactos.",
  contact_detail_lookup_failed:
    "Algunos datos de contacto no están disponibles.",
  fleet_lookup_failed: "No se pudo consultar toda la flota.",
  vehicle_lookup_failed: "No se pudo abrir el detalle del vehículo asignado.",
  vehicle_not_resolved:
    "El código de vehículo no tiene un registro relacionado.",
  vehicle_gps_relationship_unconfirmed:
    "La relación de GPS para este vehículo aún no está configurada.",
  vehicle_has_no_installed_gps:
    "ERPNext no muestra un GPS instalado en este vehículo.",
  gps_status_unconfirmed_or_unknown:
    "ERPNext no confirmó un estado operativo conocido.",
  vehicle_assignment_state_unconfirmed:
    "El vínculo con el vehículo no confirma que este GPS esté instalado y activo.",
  gps_history_lookup_failed:
    "No se pudo consultar el historial de asignaciones del GPS.",
  installed_gps_lookup_failed:
    "No se pudo validar uno o más GPS instalados contra ERPNext.",
  duplicate_primary_records: "ERPNext devolvió más de una coincidencia exacta.",
  duplicate_vehicle_records: "ERPNext devolvió más de un vehículo relacionado.",
  multiple_customer_matches:
    "Hay varios clientes que coinciden. Revisa los datos mostrados.",
  customer_management_lookup_failed:
    "No se pudieron consultar las Gestiones Cliente.",
};

function clearResults() {
  results.replaceChildren();
}

function element(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function labelFor(key) {
  return fieldLabels[key] ?? key.replaceAll("_", " ");
}

function displayValue(value) {
  if (value === null || value === undefined || value === "")
    return "No registrado";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "number" || typeof value === "string")
    return String(value);
  return null;
}

function appendFields(container, record, depth = 0) {
  if (!record || typeof record !== "object" || depth > 2) return;
  const grid = element("dl", "data-grid");
  let count = 0;

  for (const [key, value] of Object.entries(record)) {
    if (value === null || value === undefined || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        if (key === "installed_gps") {
          const item = element("div", "data-item");
          item.append(
            element("dt", "", labelFor(key)),
            element("dd", "", "Ninguno registrado"),
          );
          grid.append(item);
          count += 1;
        }
        continue;
      }
      const item = element("div", "data-item");
      const term = element("dt", "", labelFor(key));
      const definition = element("dd");
      const list = element("ul", "value-list");
      for (const child of value.slice(0, 10)) {
        const row = element("li");
        if (child && typeof child === "object") {
          const nested = element("div", "nested-value");
          appendFields(nested, child, depth + 1);
          row.append(nested);
        } else {
          row.textContent = displayValue(child) ?? "No registrado";
        }
        list.append(row);
      }
      definition.append(list);
      item.append(term, definition);
      grid.append(item);
      count += 1;
      continue;
    }
    if (typeof value === "object") {
      const item = element("div", "data-item data-item-wide");
      item.append(element("dt", "", labelFor(key)));
      const nested = element("dd");
      appendFields(nested, value, depth + 1);
      item.append(nested);
      grid.append(item);
      count += 1;
      continue;
    }
    const rendered = displayValue(value);
    if (rendered === null) continue;
    const item = element("div", "data-item");
    item.append(element("dt", "", labelFor(key)), element("dd", "", rendered));
    grid.append(item);
    count += 1;
  }

  if (count > 0) container.append(grid);
}

const recordCollator = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
});

function sortedRecords(records, key, primaryFirst = false) {
  return [...records].sort((left, right) => {
    if (primaryFirst && Boolean(left.primary) !== Boolean(right.primary))
      return left.primary ? -1 : 1;
    return recordCollator.compare(
      typeof left[key] === "string" ? left[key] : "",
      typeof right[key] === "string" ? right[key] : "",
    );
  });
}

function appendIdentifiers(container, identifiers) {
  const values = identifiers.filter(
    (item) =>
      item &&
      item.value !== null &&
      item.value !== undefined &&
      item.value !== "",
  );
  if (values.length === 0) return;
  const list = element("div", "identifier-list");
  for (const item of values) {
    const chip = element(
      "span",
      `identifier-chip${item.prominent ? " prominent" : ""}`,
    );
    chip.append(
      element("span", "identifier-label", item.label),
      element("strong", "identifier-value", String(item.value)),
    );
    list.append(chip);
  }
  container.append(list);
}

function appendRecordGrid(container, record, fields, emptyFields = []) {
  const grid = element("dl", "data-grid");
  let count = 0;
  for (const key of fields) {
    const value = record?.[key];
    if (Array.isArray(value) || (value !== null && typeof value === "object"))
      continue;
    if (
      (value === null || value === undefined || value === "") &&
      !emptyFields.includes(key)
    )
      continue;
    const item = element("div", "data-item");
    item.append(
      element("dt", "", labelFor(key)),
      element("dd", "", displayValue(value) ?? "No registrado"),
    );
    grid.append(item);
    count += 1;
  }
  if (count > 0) container.append(grid);
}

function appendSection(container, title, count, description) {
  const section = element("section", "result-section");
  const heading = element("div", "section-heading");
  const titleRow = element("div", "section-title-row");
  titleRow.append(element("h3", "", title));
  if (typeof count === "number")
    titleRow.append(element("span", "section-count", String(count)));
  heading.append(titleRow);
  if (description) heading.append(element("p", "", description));
  section.append(heading);
  container.append(section);
  return section;
}

function entityCard(
  title,
  subtitle,
  identifiers,
  record,
  fields,
  emptyFields = [],
) {
  const card = element("article", "entity-card");
  const head = element("header", "entity-head");
  head.append(element("div", "entity-title", title || "Sin nombre registrado"));
  if (subtitle) head.append(element("p", "entity-subtitle", subtitle));
  appendIdentifiers(head, identifiers);
  card.append(head);
  appendRecordGrid(card, record, fields, emptyFields);
  return card;
}

function appendContactDetails(card, label, values) {
  const row = element("div", "contact-detail");
  row.append(element("span", "contact-detail-label", label));
  const content = element("div", "contact-detail-values");
  if (values.length === 0) {
    content.append(element("span", "unregistered-value", "No registrado"));
  } else {
    for (const value of values)
      content.append(element("span", "contact-value", value));
  }
  row.append(content);
  card.append(row);
}

function renderContactCard(contact) {
  const title = contact.first_name || contact.name || "Contacto sin nombre";
  const card = entityCard(
    title,
    null,
    [{ label: "Código", value: contact.name }],
    contact,
    [],
  );
  const badge = element(
    "span",
    `contact-badge${contact.primary ? " primary" : ""}`,
    contact.primary ? "Principal" : "Contacto",
  );
  card.querySelector(".entity-head")?.append(badge);
  appendContactDetails(
    card,
    "Teléfono",
    (Array.isArray(contact.phones) ? contact.phones : [])
      .map((phone) => phone?.value)
      .filter((value) => typeof value === "string" && value.length > 0),
  );
  appendContactDetails(
    card,
    "Correo",
    (Array.isArray(contact.emails) ? contact.emails : [])
      .map((email) => email?.value)
      .filter((value) => typeof value === "string" && value.length > 0),
  );
  return card;
}

function renderNestedRecords(container, title, records, titleKey, fields) {
  if (!Array.isArray(records) || records.length === 0) return;
  const group = element("div", "nested-record-group");
  group.append(element("h4", "", title));
  const list = element("div", "entity-list compact");
  for (const record of sortedRecords(records, titleKey)) {
    list.append(
      entityCard(
        record[titleKey] || record.name || title,
        null,
        record.name && record.name !== record[titleKey]
          ? [{ label: "Código", value: record.name }]
          : [],
        record,
        fields,
      ),
    );
  }
  group.append(list);
  container.append(group);
}

function renderVehicleCard(vehicle) {
  const card = entityCard(
    vehicle.plate || vehicle.name || "Vehículo sin placa",
    [vehicle.brand, vehicle.model, vehicle.year].filter(Boolean).join(" · "),
    [
      { label: "Código", value: vehicle.name },
      { label: "Contrato origen", value: vehicle.origin_code },
    ],
    vehicle,
    ["chassis", "status", "customer_code"],
  );
  renderNestedRecords(card, "GPS instalado", vehicle.installed_gps, "imei", [
    "code",
    "stored_imei",
    "normalized_imei",
    "imei_digit_count",
    "imei_format_valid",
    "imei_issues",
    "imei_check",
    "imei_recommendation",
  ]);
  renderNestedRecords(card, "Contratos", vehicle.contracts, "business_name", [
    "status",
    "start_date",
    "end_date",
  ]);
  renderNestedRecords(
    card,
    "Anexos y servicios",
    vehicle.annexes,
    "service_name",
    [
      "status",
      "service_code",
      "vehicle_plate",
      "brand",
      "model",
      "year",
      "start_date",
      "end_date",
    ],
  );
  return card;
}

function renderCustomerCard(customer) {
  if (!customer || typeof customer !== "object") return null;
  return entityCard(
    customer.display_name ||
      customer.business_name ||
      customer.name ||
      "Cliente",
    customer.business_name &&
      customer.display_name &&
      customer.business_name !== customer.display_name
      ? customer.business_name
      : null,
    [
      { label: "Código", value: customer.customer_code || customer.name },
      {
        label: customer.document_type || "Documento",
        value: customer.document,
      },
      { label: "Usuario", value: customer.username },
    ],
    customer,
    ["business_group", "business_name_ge", "status"],
  );
}

function renderStructuredResource(body, resource) {
  if (resource.type === "customer") {
    const customer = appendSection(body, "Datos del cliente");
    appendIdentifiers(customer, [
      { label: "Código", value: resource.name },
      {
        label: resource.document_type || "Documento",
        value: resource.document,
        prominent: true,
      },
      { label: "Usuario", value: resource.username },
    ]);
    appendRecordGrid(customer, resource, [
      "business_name",
      "display_name",
      "business_group",
      "business_name_ge",
      "status",
    ]);

    const contacts = sortedRecords(
      Array.isArray(resource.contacts) ? resource.contacts : [],
      "first_name",
      true,
    );
    const contactSection = appendSection(
      body,
      "Contactos",
      contacts.length,
      "Los contactos principales aparecen primero.",
    );
    const contactList = element("div", "entity-list");
    for (const contact of contacts)
      contactList.append(renderContactCard(contact));
    if (contacts.length === 0)
      contactList.append(
        element("p", "section-empty", "No hay contactos registrados."),
      );
    contactSection.append(contactList);

    const managements = sortedRecords(
      Array.isArray(resource.customer_managements)
        ? resource.customer_managements
        : [],
      "last_modification_time",
      true,
    );
    const managementSection = appendSection(
      body,
      "Gestiones Cliente",
      managements.length,
    );
    const managementList = element("div", "entity-list");
    for (const management of managements) {
      managementList.append(
        entityCard(
          "Gestión",
          management.customer_name || management.business_name || null,
          [
            { label: "Código", value: management.name, prominent: true },
            { label: "Cliente", value: management.customer_code },
            { label: "Documento", value: management.customer_document },
            { label: "Origen", value: management.endpoint_origin },
            {
              label: "Última modificación",
              value: management.last_modification_time,
            },
          ],
          management,
          [
            "customer_document_type",
            "customer_user",
            "business_code",
            "business_document",
            "business_name",
            "business_user",
            "primary_contact_name",
            "primary_contact_number",
          ],
        ),
      );
      renderNestedRecords(
        managementList,
        "Contratos de la gestión",
        management.contracts,
        "contract_code",
        [
          "vehicle_plate",
          "vehicle_status",
          "contract_start_date",
          "contract_end_date",
          "gps_code",
          "gps_imei",
          "brand_name",
          "gps_protocol",
          "gps_coverage",
        ],
      );
      renderNestedRecords(
        managementList,
        "Servicios de la gestión",
        management.services,
        "service",
        ["synchronized"],
      );
    }
    if (managements.length === 0)
      managementList.append(
        element("p", "section-empty", "No hay Gestiones Cliente registradas."),
      );
    managementSection.append(managementList);

    const vehicles = sortedRecords(
      Array.isArray(resource.vehicles) ? resource.vehicles : [],
      "plate",
    );
    const vehicleSection = appendSection(body, "Flota", vehicles.length);
    const vehicleList = element("div", "entity-list");
    for (const vehicle of vehicles)
      vehicleList.append(renderVehicleCard(vehicle));
    if (vehicles.length === 0)
      vehicleList.append(
        element("p", "section-empty", "No hay vehículos asociados."),
      );
    vehicleSection.append(vehicleList);
    return;
  }

  if (resource.type === "vehicle") {
    const vehicleSection = appendSection(body, "Vehículo");
    vehicleSection.append(
      entityCard(
        "Vehículo",
        [resource.brand, resource.model, resource.year]
          .filter(Boolean)
          .join(" · "),
        [
          { label: "Placa", value: resource.plate, prominent: true },
          { label: "Código", value: resource.name },
        ],
        resource,
        ["chassis", "status"],
      ),
    );
    const gps = sortedRecords(
      Array.isArray(resource.installed_gps) ? resource.installed_gps : [],
      "imei",
    );
    const gpsSection = appendSection(body, "GPS instalado", gps.length);
    const gpsList = element("div", "entity-list");
    for (const item of gps) {
      gpsList.append(
        entityCard(
          "GPS instalado",
          "Equipo instalado",
          [
            { label: "IMEI", value: item.imei, prominent: true },
            { label: "Código", value: item.code },
          ],
          item,
          [],
        ),
      );
    }
    if (gps.length === 0)
      gpsList.append(
        element("p", "section-empty", "No hay GPS instalado registrado."),
      );
    gpsSection.append(gpsList);

    const customerSection = appendSection(body, "Cliente asociado");
    const customerCard = renderCustomerCard(resource.customer);
    customerSection.append(
      customerCard ??
        element("p", "section-empty", "No hay un cliente asociado registrado."),
    );
    renderNestedRecords(
      body,
      "Contratos",
      resource.contracts,
      "business_name",
      ["status", "start_date", "end_date"],
    );
    renderNestedRecords(
      body,
      "Anexos y servicios",
      resource.annexes,
      "service_name",
      [
        "status",
        "service_code",
        "brand",
        "model",
        "year",
        "start_date",
        "end_date",
      ],
    );
    return;
  }

  if (resource.type === "gps") {
    const gpsSection = appendSection(body, "Identificación GPS");
    gpsSection.append(
      entityCard(
        "Equipo GPS",
        "Dispositivo consultado",
        [
          { label: "IMEI", value: resource.imei, prominent: true },
          { label: "Código", value: resource.name },
          { label: "SIM", value: resource.sim },
        ],
        resource,
        [
          "gsm",
          "status",
          "assigned",
          "imei_digit_count",
          "imei_format_valid",
          "imei_issues",
          "imei_check",
          "imei_recommendation",
        ],
      ),
    );

    const previousVehicle = resource.previous_vehicle;
    const vehicleSection = appendSection(
      body,
      previousVehicle
        ? "Vehículo anterior (referencia histórica)"
        : "Vehículo asociado",
      undefined,
      previousVehicle
        ? "El GPS consultado está libre actualmente. Este vehículo figura en su historial de ERPNext."
        : undefined,
    );
    vehicleSection.append(
      resource.vehicle
        ? renderVehicleCard(resource.vehicle)
        : previousVehicle
          ? renderVehicleCard(previousVehicle)
          : element(
              "p",
              "section-empty",
              resource.assigned === false
                ? resource.previous_vehicle_code
                  ? `ERPNext indica que el GPS está libre. No se pudo consultar el vehículo anterior (${resource.previous_vehicle_code}).`
                  : "ERPNext indica que el GPS está libre y no tiene un vehículo anterior registrado."
                : "No hay un vehículo asociado registrado.",
            ),
    );
    if (resource.previous_assignment) {
      const historySection = appendSection(body, "Última liberación");
      historySection.append(
        entityCard(
          "GPS liberado",
          "Cambio registrado en el historial de ERPNext",
          [],
          resource.previous_assignment,
          ["changed_at", "changed_by", "vehicle_code"],
        ),
      );
    }
    const customerSection = appendSection(body, "Cliente asociado");
    const customerCard = renderCustomerCard(resource.customer);
    customerSection.append(
      customerCard ??
        element("p", "section-empty", "No hay un cliente asociado registrado."),
    );
    renderNestedRecords(
      body,
      "Contratos",
      resource.contracts,
      "business_name",
      ["status", "start_date", "end_date"],
    );
    renderNestedRecords(
      body,
      "Anexos y servicios",
      resource.annexes,
      "service_name",
      [
        "status",
        "service_code",
        "brand",
        "model",
        "year",
        "start_date",
        "end_date",
      ],
    );
    return;
  }

  appendFields(body, resource);
}

function toneFor(status, conflicts) {
  if (status === "available") return "status-ready";
  if (status === "assigned" || status === "inactive") return "status-blocked";
  if (status === "partial" || (status === "unknown" && conflicts.length > 0))
    return "status-warning";
  return "status-neutral";
}

function statusText(status, conflicts) {
  if (
    status === "partial" &&
    conflicts.some((conflict) => conflict.active === true)
  )
    return "Asignación detectada · datos parciales";
  if (status === "unknown" && conflicts.length > 0)
    return "Relación vinculada · estado por confirmar";
  return statusLabels[status] ?? "Estado por confirmar";
}

function renderNotice(message, kind = "") {
  clearResults();
  results.append(element("p", `notice ${kind}`.trim(), message));
}

function renderResult(result) {
  clearResults();
  if (result.status === "not_found") {
    renderNotice("No se encontró un registro con ese dato.");
    return;
  }

  const card = element("article", "result-card");
  const head = element("header", "card-head");
  const title = element("div", "card-title");
  const resource = result.resource ?? {};
  const typeName =
    resource.type === "gps"
      ? "GPS"
      : resource.type === "vehicle"
        ? "Vehículo"
        : "Cliente";
  const heading =
    (resource.type === "customer" &&
      (resource.display_name || resource.business_name)) ||
    resource.plate ||
    resource.imei ||
    resource.document ||
    resource.name ||
    typeName;
  title.append(element("p", "", typeName), element("h2", "", String(heading)));
  appendIdentifiers(
    title,
    resource.type === "customer"
      ? [
          { label: "Código", value: resource.name },
          {
            label: resource.document_type || "Documento",
            value: resource.document,
          },
          { label: "Usuario", value: resource.username },
        ]
      : resource.type === "vehicle"
        ? [{ label: "Código", value: resource.name }]
        : resource.type === "gps"
          ? [
              { label: "Código", value: resource.name },
              { label: "SIM", value: resource.sim },
            ]
          : [],
  );
  head.append(
    title,
    element(
      "span",
      `status ${toneFor(result.status, result.conflicts ?? [])}`,
      statusText(result.status, result.conflicts ?? []),
    ),
  );

  const body = element("div", "card-body");
  renderStructuredResource(body, resource);

  const truncationLabels = {
    contacts: "Se muestran solo los primeros contactos.",
    vehicles: "Se muestran solo los primeros vehículos.",
    contracts: "Se muestran solo los primeros contratos y anexos.",
  };
  const truncated = Object.keys(result.truncated ?? {}).filter(
    (key) => result.truncated[key],
  );
  if (truncated.length > 0) {
    const notice = element("p", "truncation-notice");
    notice.textContent = truncated
      .map(
        (key) => truncationLabels[key] ?? "Algunos resultados son parciales.",
      )
      .join(" ");
    body.append(notice);
  }

  if (Array.isArray(result.warnings) && result.warnings.length > 0) {
    const list = element("ul", "warning-list");
    for (const warning of result.warnings)
      list.append(
        element(
          "li",
          "",
          warningLabels[warning] ??
            "Algunos datos relacionados están incompletos.",
        ),
      );
    body.append(list);
  }

  if (Array.isArray(result.conflicts) && result.conflicts.length > 0) {
    const details = element("details", "conflict-details");
    details.append(element("summary", "", "Ver detalle del conflicto"));
    const content = element("div", "conflict-content");
    for (const conflict of result.conflicts) {
      const block = element("section", "conflict-block");
      block.append(
        element(
          "h3",
          "",
          conflict.type === "vehicle_assignment"
            ? "Asignación de GPS"
            : "Recurso relacionado",
        ),
      );
      appendFields(block, conflict);
      content.append(block);
    }
    details.append(content);
    body.append(details);
  }

  if (result.consulted_at) {
    const date = new Date(result.consulted_at);
    const renderedDate = Number.isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat("es-PE", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(date);
    if (renderedDate)
      body.append(element("p", "consulted-at", `Consultado: ${renderedDate}`));
  }

  card.append(head, body);
  results.append(card);
}

function updateCriterion() {
  const type = typeSelect.value;
  const configs = {
    gps: {
      label: "IMEI o código GPS",
      placeholder: "Ej. 866557086578491 o GPS2-00093819",
      max: "64",
      mode: "search",
    },
    plate: {
      label: "Placa del vehículo",
      placeholder: "Ej. ABC-123",
      max: "17",
      mode: "text",
    },
    client: {
      label: "Cliente: DNI, RUC, CLI, nombre o usuario",
      placeholder: "Ej. 74854208, CLI-00038929 o correo",
      max: "64",
      mode: "search",
    },
    dni: {
      label: "Número de DNI",
      placeholder: "Ingresa el DNI",
      max: "8",
      mode: "numeric",
    },
    ruc: {
      label: "Número de RUC",
      placeholder: "Ingresa el RUC",
      max: "11",
      mode: "numeric",
    },
  };
  const config = configs[type] ?? configs.gps;
  valueLabel.textContent = config.label;
  valueInput.placeholder = config.placeholder;
  valueInput.maxLength = Number(config.max);
  valueInput.inputMode = config.mode;
  valueInput.value = "";
  valueInput.setCustomValidity("");
}

typeSelect.addEventListener("change", updateCriterion);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const value = valueInput.value.trim();
  if (!value) {
    valueInput.setCustomValidity("Ingresa un dato para buscar.");
    valueInput.reportValidity();
    return;
  }
  valueInput.setCustomValidity("");

  const selectedType = typeSelect.value;
  const payload =
    selectedType === "dni" || selectedType === "ruc"
      ? { type: "document", documentType: selectedType.toUpperCase(), value }
      : selectedType === "gps"
        ? { type: "gps", value }
        : { type: selectedType, value };

  submitButton.disabled = true;
  form.setAttribute("aria-busy", "true");
  renderNotice("Consultando ERPNext…", "loading");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch("/api/v1/lookups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      console.error("[lookup] API error", {
        status: response.status,
        code: result?.error?.code ?? "unknown",
        request_id: result?.request_id ?? response.headers.get("X-Request-ID"),
      });
      const errors = {
        400: "Revisa el tipo y formato del dato ingresado.",
        401: "Tu sesión no está autorizada. Vuelve a ingresar desde Cloudflare Access.",
        403: "Tu usuario no tiene permiso para usar el Inspector.",
        413: "El dato ingresado supera el tamaño permitido.",
        429: "Alcanzaste el límite temporal de consultas. Inténtalo más tarde.",
        502: "ERPNext rechazó la consulta. Contacta al administrador.",
      };
      renderNotice(
        errors[response.status] ??
          "No se pudo completar la consulta. Inténtalo nuevamente.",
        "error",
      );
      return;
    }
    if (!result || typeof result.status !== "string") {
      renderNotice(
        "La respuesta recibida no tiene un formato válido. Inténtalo nuevamente.",
        "error",
      );
      return;
    }
    renderResult(result);
  } catch (error) {
    if (error && error.name === "AbortError") {
      renderNotice(
        "La consulta tardó demasiado. Verifica la conexión e inténtalo nuevamente.",
        "error",
      );
    } else {
      renderNotice(
        "No se pudo conectar. Verifica la conexión e inténtalo nuevamente.",
        "error",
      );
    }
  } finally {
    window.clearTimeout(timeout);
    form.removeAttribute("aria-busy");
    submitButton.disabled = false;
  }
});

if (emptyState) results.append(emptyState);
