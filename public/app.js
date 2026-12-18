import { renderApiRequests } from "./erp-log.js";

const form = document.querySelector("#lookup-form");
const typeSelect = document.querySelector("#lookup-type");
const valueInput = document.querySelector("#lookup-value");
const valueLabel = document.querySelector("#value-label");
const submitButton = document.querySelector("#submit-button");
const results = document.querySelector("#results");
const emptyState = document.querySelector("#empty-state");

const fieldLabels = {
  type: "Tipo",
  assigned: "Asignado en ERP",
  brand_name: "Marca",
  gps_protocol: "Protocolo GPS",
  gps_coverage: "Cobertura GPS",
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
  imei_digit_count: "Cantidad de caracteres del dispositivo",
  vehicle_character_count: "Cantidad de caracteres del vehículo",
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
  results.classList.remove("has-api-log");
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

const icons = {
  gps: "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  vehicle: "M3 17v-6l3-6h12l3 6v6H3ZM3 11h18M6 14h2m8 0h2M5 17v3m14-3v3",
  customer: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2c0-7 16-7 16 0v2",
  contract: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6",
  line: "M6 2h12v20H6zM11 18h2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  reset: "M3 11a9 9 0 1 1 2 7M3 5v6h6",
  info: "M3 5h18v14H3zM7 10h3m-3 4h6m3-4h1",
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  return svg;
}

function appendSection(container, title, symbol, count) {
  const section = element("details", "result-section");
  const summary = element("summary");
  const heading = element("h3", "", title);
  summary.append(icon(symbol), heading);
  if (typeof count === "number")
    summary.append(element("span", "section-count", String(count)));
  section.append(summary);
  container.append(section);
  return section;
}

function customerName(customer) {
  return customer?.display_name || customer?.business_name || customer?.name;
}

function vehicleModel(vehicle) {
  return [vehicle?.brand, vehicle?.model, vehicle?.year]
    .filter(Boolean)
    .join(" · ");
}

function appendFact(grid, symbol, label, value, hint) {
  if (!value) return;
  const item = element("div", "fact");
  const term = element("dt", "", label);
  term.prepend(icon(symbol));
  const detail = element("dd", "", value);
  if (hint && hint !== value) detail.append(element("small", "", hint));
  item.append(term, detail);
  grid.append(item);
}

function renderOverview(card, resource) {
  const grid = element("dl", "overview");
  if (resource.type === "customer") {
    appendFact(
      grid,
      "info",
      resource.document_type || "Documento",
      resource.document,
      resource.username,
    );
    if (!resource.document)
      appendFact(grid, "info", "Usuario", resource.username);
    const primary = resource.contacts?.find((contact) => contact.primary);
    if (primary)
      appendFact(
        grid,
        "customer",
        "Contacto principal",
        primary.first_name || primary.name,
        primary.phones?.[0]?.value || primary.emails?.[0]?.value,
      );
  } else {
    const vehicle = resource.vehicle;
    if (resource.type === "gps" && vehicle) {
      appendFact(
        grid,
        "vehicle",
        "Vehículo vinculado",
        vehicle.plate || vehicle.name,
        [vehicle.name, vehicleModel(vehicle)]
          .filter((value) => value && value !== (vehicle.plate || vehicle.name))
          .join(" · "),
      );
    }
    appendFact(
      grid,
      "customer",
      "Cliente",
      customerName(resource.customer),
      resource.customer?.name,
    );
    if (resource.type === "vehicle") {
      for (const gps of resource.installed_gps ?? []) {
        appendFact(
          grid,
          "gps",
          "GPS instalado",
          gps.imei || gps.code || "Sin identificar",
          [
            gps.code !== gps.imei && gps.imei && gps.code,
            Number.isInteger(gps.imei_digit_count) &&
              `${gps.imei_digit_count} dígitos`,
            gps.imei_check,
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }
    } else {
      appendFact(grid, "line", "Línea", resource.gsm);
    }
    const contracts = (resource.contracts ?? [])
      .map((item) => item.name)
      .filter(Boolean);
    if (contracts.length)
      appendFact(
        grid,
        "contract",
        contracts.length === 1 ? "Contrato" : "Contratos",
        contracts.join(" · "),
      );
    else
      appendFact(
        grid,
        "contract",
        "Contrato origen",
        resource.origin_code || vehicle?.origin_code,
      );
  }
  if (grid.childElementCount) card.append(grid);
}

function renderMatches(card, matches) {
  const list = element("ul", "matches");
  for (const customer of matches) {
    const row = element("li");
    const label = element("div");
    label.append(
      element("strong", "", customerName(customer) || "Sin nombre"),
      element(
        "small",
        "",
        [
          customer.name,
          customer.document &&
            `${customer.document_type || "Documento"} ${customer.document}`,
          customer.username,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    row.append(label);
    if (customer.name) {
      const select = element("button", "secondary", "Ver cliente");
      select.type = "button";
      select.setAttribute("aria-label", `Ver cliente ${customer.name}`);
      select.addEventListener("click", () => {
        typeSelect.value = "client";
        updateCriterion();
        valueInput.value = customer.name;
        valueInput.focus();
        form.requestSubmit();
      });
      row.append(select);
    }
    list.append(row);
  }
  card.append(list);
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

const gpsFields = [
  "stored_imei",
  "normalized_imei",
  "imei_digit_count",
  "imei_format_valid",
  "imei_issues",
  "imei_check",
  "imei_recommendation",
];
const contractFields = ["status", "start_date", "end_date"];
const annexFields = [
  "parent",
  "status",
  "service_code",
  "vehicle_plate",
  "brand",
  "model",
  "year",
  "start_date",
  "end_date",
];

function renderVehicleDetails(container, vehicle) {
  appendRecordGrid(container, vehicle, [
    "chassis",
    "status",
    "customer_code",
    "vehicle_character_count",
  ]);
  renderNestedRecords(
    container,
    "GPS instalado",
    vehicle.installed_gps,
    "imei",
    ["code", ...gpsFields],
  );
  renderNestedRecords(
    container,
    "Contratos",
    vehicle.contracts,
    "business_name",
    contractFields,
  );
  renderNestedRecords(
    container,
    "Anexos y servicios",
    vehicle.annexes,
    "service_name",
    annexFields,
  );
}

function renderFleet(section, vehicles) {
  const table = element("table", "fleet");
  table.setAttribute("aria-label", "Flota del cliente");
  const head = table.createTHead().insertRow();
  const columns = [
    "Placa",
    "Marca y modelo",
    "GPS / IMEI",
    "Contrato origen",
    "Detalle",
  ];
  for (const name of columns) head.append(element("th", "", name));
  const rows = table.createTBody();
  for (const [index, vehicle] of vehicles.entries()) {
    const row = rows.insertRow();
    const plate = vehicle.plate || vehicle.name || "Sin placa";
    const gps = (vehicle.installed_gps ?? [])
      .map((item) => item.imei || item.code)
      .filter(Boolean);
    const values = [
      plate,
      vehicleModel(vehicle),
      gps.join(" · "),
      vehicle.origin_code,
    ];
    for (const [i, value] of values.entries()) {
      const cell = row.insertCell();
      cell.append(
        element("span", "mobile-label", columns[i]),
        element("span", "cell-value", value || "No registrado"),
      );
    }
    const button = element("button", "secondary", "Ver más");
    button.type = "button";
    row.insertCell().append(button);
    const detail = rows.insertRow();
    detail.hidden = true;
    detail.id = `vehicle-${index}`;
    const content = detail.insertCell();
    content.colSpan = columns.length;
    appendRecordGrid(content, vehicle, ["name"]);
    renderVehicleDetails(content, vehicle);
    button.setAttribute("aria-controls", detail.id);
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", `Detalle de ${plate}`);
    button.addEventListener("click", () => {
      detail.hidden = !detail.hidden;
      button.setAttribute("aria-expanded", String(!detail.hidden));
      button.textContent = detail.hidden ? "Ver más" : "Ver menos";
    });
  }
  section.append(table);
}

function renderStructuredResource(body, resource) {
  if (resource.type === "customer") {
    const customer = appendSection(body, "Datos del cliente", "info");
    appendRecordGrid(
      customer,
      resource,
      [
        "business_name",
        "display_name",
        "business_group",
        "business_name_ge",
        "status",
      ].filter((key) => resource[key] !== customerName(resource)),
    );
    if (!customer.querySelector("dl")) customer.remove();

    const contacts = sortedRecords(resource.contacts ?? [], "first_name", true);
    const contactSection = appendSection(
      body,
      "Contactos",
      "customer",
      contacts.length,
    );
    const contactList = element("div", "entity-list");
    for (const contact of contacts)
      contactList.append(renderContactCard(contact));
    if (!contacts.length)
      contactList.append(
        element("p", "section-empty", "Sin contactos en la respuesta."),
      );
    contactSection.append(contactList);

    const vehicles = sortedRecords(resource.vehicles ?? [], "plate");
    const fleet = appendSection(body, "Flota", "vehicle", vehicles.length);
    if (vehicles.length) renderFleet(fleet, vehicles);
    else
      fleet.append(
        element("p", "section-empty", "Sin vehículos en la respuesta."),
      );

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
      "contract",
      managements.length,
    );
    const managementList = element("div", "entity-list");
    for (const management of managements) {
      const managementCard = entityCard(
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
      );
      managementList.append(managementCard);
      renderNestedRecords(
        managementCard,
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
        managementCard,
        "Servicios de la gestión",
        management.services,
        "service",
        ["synchronized"],
      );
    }
    if (managements.length === 0)
      managementList.append(
        element("p", "section-empty", "Sin gestiones en la respuesta."),
      );
    managementSection.append(managementList);

    return;
  }

  if (resource.type === "vehicle") {
    const vehicle = appendSection(body, "Datos del vehículo", "vehicle");
    appendRecordGrid(vehicle, resource, [
      "chassis",
      "status",
      "vehicle_character_count",
      "origin_code",
    ]);
    if (!vehicle.querySelector("dl")) vehicle.remove();
    if (resource.installed_gps?.length) {
      const gps = appendSection(
        body,
        "Validación de GPS",
        "gps",
        resource.installed_gps.length,
      );
      const list = element("div", "entity-list");
      for (const item of sortedRecords(resource.installed_gps, "imei"))
        list.append(
          entityCard(
            item.code || item.imei || "GPS",
            null,
            [],
            item,
            gpsFields,
          ),
        );
      gps.append(list);
    }
  } else if (resource.type === "gps") {
    const gps = appendSection(body, "Información técnica del GPS", "gps");
    appendRecordGrid(gps, resource, [
      "sim",
      "status",
      "assigned",
      "imei_digit_count",
      "imei_format_valid",
      "imei_check",
      "imei_issues",
      "imei_recommendation",
    ]);
    if (!gps.querySelector("dl")) gps.remove();
    if (resource.vehicle) {
      const vehicle = appendSection(body, "Vehículo asociado", "vehicle");
      appendRecordGrid(vehicle, resource.vehicle, ["name", "origin_code"]);
      renderVehicleDetails(vehicle, resource.vehicle);
      if (!vehicle.querySelector("dl, h4")) vehicle.remove();
    }
  } else {
    appendFields(body, resource);
    return;
  }

  if (resource.customer) {
    const customer = appendSection(body, "Cliente asociado", "customer");
    appendRecordGrid(
      customer,
      resource.customer,
      [
        "name",
        "business_name",
        "document_type",
        "document",
        "username",
        "business_group",
        "business_name_ge",
        "status",
      ].filter(
        (key) => resource.customer[key] !== customerName(resource.customer),
      ),
    );
    if (!customer.querySelector("dl")) customer.remove();
  }
  const count =
    (resource.contracts?.length ?? 0) + (resource.annexes?.length ?? 0);
  if (count) {
    const contracts = appendSection(
      body,
      "Contratos y servicios",
      "contract",
      count,
    );
    renderNestedRecords(
      contracts,
      "Contratos",
      resource.contracts,
      "business_name",
      contractFields,
    );
    renderNestedRecords(
      contracts,
      "Anexos y servicios",
      resource.annexes,
      "service_name",
      annexFields,
    );
  }
  const previous = resource.previous_vehicle;
  if (
    previous ||
    resource.previous_vehicle_code ||
    resource.previous_assignment ||
    Object.values(resource.audit ?? {}).some(Boolean)
  ) {
    const history = appendSection(body, "Historial y auditoría", "clock");
    if (previous || resource.previous_vehicle_code) {
      history.append(
        element("h4", "", "Vehículo anterior (referencia histórica)"),
        element(
          "p",
          "",
          [
            previous?.plate,
            previous?.name || resource.previous_vehicle_code,
            vehicleModel(previous),
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      );
      if (previous) renderVehicleDetails(history, previous);
    }
    if (resource.previous_assignment) {
      history.append(element("h4", "", "Última liberación"));
      appendRecordGrid(history, resource.previous_assignment, [
        "changed_at",
        "changed_by",
        "vehicle_code",
      ]);
    }
    if (Object.values(resource.audit ?? {}).some(Boolean)) {
      history.append(element("h4", "", "Auditoría ERP"));
      appendRecordGrid(history, resource.audit, [
        "owner",
        "modified_by",
        "modified",
      ]);
    }
  }
}

function toneFor(status) {
  if (status === "found") return "status-found";
  if (status === "available") return "status-ready";
  if (status === "assigned" || status === "inactive") return "status-blocked";
  if (status === "partial" || status === "unknown") return "status-warning";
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

function newSearchButton() {
  const button = element("button", "secondary", "Nueva búsqueda");
  button.type = "button";
  button.prepend(icon("reset"));
  button.addEventListener("click", () => {
    clearResults();
    results.append(emptyState);
    updateCriterion();
    valueInput.focus();
  });
  return button;
}

function renderNotice(message, kind = "") {
  clearResults();
  const notice = element("div", `notice ${kind}`.trim());
  notice.append(element("p", "", message));
  if (kind !== "loading") notice.append(newSearchButton());
  results.append(notice);
}

function renderHeader(card, result, resource) {
  const head = element("header", "card-head");
  const title = element("div", "card-title");
  const type = resource.type;
  const matches = resource.matches?.length;
  const labels = { gps: "GPS", vehicle: "Vehículo", customer: "Cliente" };
  const heading = matches
    ? "Clientes encontrados"
    : (type === "customer" && customerName(resource)) ||
      resource.plate ||
      resource.name ||
      resource.imei ||
      resource.document ||
      labels[type];
  title.append(element("h2", "", heading));
  if (!matches) {
    const meta = [];
    if (resource.name && resource.name !== heading) meta.push(resource.name);
    if (resource.imei && resource.imei !== heading)
      meta.push(`IMEI ${resource.imei}`);
    if (Number.isInteger(resource.imei_digit_count))
      meta.push(`${resource.imei_digit_count} dígitos`);
    if (type === "vehicle") meta.push(vehicleModel(resource));
    if (meta.filter(Boolean).length)
      title.append(element("p", "", meta.filter(Boolean).join(" · ")));
  }
  const mark = element("span", "resource-mark");
  mark.append(icon(type));
  const conflicts = result.conflicts ?? [];
  head.append(
    mark,
    title,
    element(
      "span",
      `status ${toneFor(result.status)}`,
      matches
        ? `${matches} coincidencias`
        : statusText(result.status, conflicts),
    ),
  );
  card.append(head);
}

function renderWarnings(card, result, resource) {
  const truncationLabels = {
    contacts: "Se muestran solo los primeros contactos.",
    vehicles: "Se muestran solo los primeros vehículos.",
    contracts: "Se muestran solo los primeros contratos y anexos.",
    customerManagements: "Se muestran solo las primeras gestiones.",
  };
  const notices = new Set();
  for (const warning of result.warnings ?? []) {
    if (warning === "contracts_truncated" && result.truncated?.contracts)
      continue;
    if (warning === "multiple_customer_matches" && resource.matches?.length)
      continue;
    notices.add(
      warningLabels[warning] ?? "Algunos datos relacionados están incompletos.",
    );
  }
  for (const [key, value] of Object.entries(result.truncated ?? {})) {
    if (value)
      notices.add(truncationLabels[key] ?? "Algunos resultados son parciales.");
  }
  const devices =
    resource.type === "gps" ? [resource] : (resource.installed_gps ?? []);
  for (const gps of devices) {
    if (gps.imei_issues || gps.imei_format_valid === false)
      notices.add(
        [
          gps.code,
          gps.imei_issues || "Formato de IMEI inválido",
          gps.imei_recommendation,
        ]
          .filter(Boolean)
          .join(" · "),
      );
  }
  if (notices.size) {
    const list = element("ul", "warning-list");
    for (const notice of notices) list.append(element("li", "", notice));
    card.append(list);
  }
}

function renderResult(result) {
  if (result.status === "not_found" || result.status === "unavailable") {
    const missing = result.status === "not_found";
    renderNotice(
      missing
        ? "No se encontró un registro con ese dato."
        : "ERP temporalmente no disponible. Inténtalo nuevamente.",
      missing ? "" : "error",
    );
    return;
  }
  clearResults();
  const card = element("article", "result-card");
  const resource = result.resource ?? {};
  renderHeader(card, result, resource);
  if (!resource.matches?.length) renderOverview(card, resource);
  renderWarnings(card, result, resource);

  if (Array.isArray(result.conflicts) && result.conflicts.length > 0) {
    const details = element("details", "conflict-details");
    details.append(element("summary", "", "Ver detalle del conflicto"));
    const content = element("div", "conflict-content");
    for (const conflict of result.conflicts) {
      const { type, ...fields } = conflict;
      const block = element("section", "conflict-block");
      block.append(
        element(
          "h3",
          "",
          type === "vehicle_assignment"
            ? "Asignación de GPS"
            : "Recurso relacionado",
        ),
      );
      appendFields(block, fields);
      content.append(block);
    }
    details.append(content);
    card.append(details);
  }

  if (resource.matches?.length) renderMatches(card, resource.matches);
  else if (!result.warnings?.includes("duplicate_primary_records")) {
    const body = element("div", "card-body");
    renderStructuredResource(body, resource);
    card.append(body);
  }
  const footer = element("footer", "result-footer");
  if (result.consulted_at) {
    const date = new Date(result.consulted_at);
    const renderedDate = Number.isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat("es-PE", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(date);
    if (renderedDate) {
      const time = element(
        "p",
        "consulted-at",
        `Consultado el ${renderedDate}${result.from_cache ? " · En caché" : ""}`,
      );
      time.prepend(icon("clock"));
      footer.append(time);
    }
  }
  footer.append(newSearchButton());
  card.append(footer);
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

typeSelect.addEventListener("change", () => {
  clearResults();
  results.append(emptyState);
  updateCriterion();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitButton.disabled) return;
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

  typeSelect.disabled = true;
  valueInput.readOnly = true;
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
        503: "Servicio temporalmente no disponible. Inténtalo nuevamente.",
      };
      renderNotice(
        errors[response.status] ??
          "No se pudo completar la consulta. Inténtalo nuevamente.",
        "error",
      );
    } else if (!result || typeof result.status !== "string") {
      renderNotice(
        "La respuesta recibida no tiene un formato válido. Inténtalo nuevamente.",
        "error",
      );
    } else {
      renderResult(result);
    }
    const panel = renderApiRequests(
      result?.erp_requests,
      payload,
      response.status,
      element,
    );
    if (panel) {
      results.append(panel);
      results.classList.add("has-api-log");
    }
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
    typeSelect.disabled = false;
    valueInput.readOnly = false;
    submitButton.disabled = false;
  }
});
