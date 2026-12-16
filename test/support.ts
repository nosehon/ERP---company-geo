import { type ErpSchema, referenceSchema } from "../src/erp/schema";
import {
  customerWithContactAndFleet,
  emptyResult,
  gpsAssigned,
  gpsAvailable,
  gpsInactive,
  syntheticDniCustomer,
  vehicleAssigned,
} from "./fixtures/responses";

export function confirmedTestSchema(): ErpSchema {
  const schema = structuredClone(referenceSchema);
  schema.gps.fields.status = "status";
  schema.gps.fields.assigned = "assigned";
  schema.gps.availableValues = ["Enabled"];
  schema.gps.inactiveValues = ["Disabled"];
  schema.vehicle.fields.chassis = "chassis";
  schema.vehicle.fields.brand = "brand";
  schema.vehicle.fields.model = "model";
  schema.vehicle.fields.year = "year";
  schema.vehicle.fields.status = "status";
  schema.vehicle.activeValues = ["Enabled"];
  schema.vehicle.inactiveValues = ["Disabled"];
  schema.vehicle.fields.gpsRows = ["tb_gps"];
  schema.annex.activeValues = ["Active"];
  schema.annex.inactiveValues = ["Cancelled"];
  schema.contract.activeValues = ["Active"];
  schema.contract.inactiveValues = ["Cancelled"];
  return schema;
}

export type FixtureRequest = (
  url: URL,
  init: RequestInit,
) => Response | Promise<Response>;

export function fixtureFetcher(respond?: FixtureRequest): typeof fetch {
  const datasets: Record<string, unknown[]> = {
    "GPS V2": [...gpsAvailable.data, ...gpsAssigned.data, ...gpsInactive.data],
    "Vehiculo V2": [vehicleAssigned.data[0]],
    Customer: [
      customerWithContactAndFleet.customer.data[0],
      syntheticDniCustomer.data[0],
    ],
    "Dynamic Link": customerWithContactAndFleet.dynamicLinks.data,
    Contact: customerWithContactAndFleet.contact.data,
    "Anexo Contrato": [
      {
        name: "ANNEX-SYN-VEH-001",
        parent: "CONTRACT-SYN-001",
        vehicle_code: "VEH-SYN-001",
        vehicle_plate: "TEST-001",
        vehicle_status: "Active",
        service_code: "SERVICE-SYN-001",
        service_name: "Servicio sintético",
        vehicle_brand: "Marca sintética",
        vehicle_model: "Modelo de prueba",
        vehicle_year: "2025",
        vehicle_type: "Motocicleta",
        start_date: "2026-01-01",
        end_date: "2026-12-31",
      },
    ],
    ContratoV2: [
      {
        name: "CONTRACT-SYN-001",
        contract_status: "Active",
        business_name: "Empresa de prueba ficticia",
        start_date: "2025-01-01",
        end_date: "2026-12-31",
        owner: "fixture-owner",
        modified_by: "fixture-editor",
        modified: "2026-01-02 00:00:00",
      },
    ],
    "Gestiones Cliente": [
      {
        name: "GCLI-SYN-001",
        customer_code: "CUSTOMER-SYN-001",
        customer_document_type: "RUC",
        customer_document: "00000000000",
        customer_name: "Cliente sintético",
        customer_user: "usuario@example.invalid",
        endpoint_origin: "WEBHOOK",
        is_redsatel_customer: 1,
        business_code: "CLI-00002777",
        business_document: "00000000000",
        business_name: "Grupo sintético",
        business_user: "grupo@example.invalid",
        primary_contact_name: "Contacto sintético",
        primary_contact_number: "000000000",
        last_modification_time: "2026-12-16 09:00:00",
        tb_contracts: [
          {
            contract_code: "CONTRACT-SYN-001",
            vehicle_plate: "TEST-001",
            vehicle_status: "Habilitado",
            contract_start_date: "2026-01-01",
            contract_end_date: "2026-12-31",
            gps_code: "GPS-SYN-002",
            gps_imei: "000000000000002",
          },
        ],
        tb_services: [{ service: "MONITORING-DASHBOARD", synchronized: 1 }],
      },
    ],
  };

  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (respond) return respond(url, init);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const resource = decodeURIComponent(pathParts.at(-1) ?? "");
    const parentResource = decodeURIComponent(pathParts.at(-2) ?? "");
    const isOrQuery = url.searchParams.has("or_filters");
    const query = JSON.parse(
      url.searchParams.get(isOrQuery ? "or_filters" : "filters") ?? "[]",
    ) as unknown[][];
    const limit = Number(url.searchParams.get("limit_page_length") ?? "20");
    if (datasets[parentResource]) {
      const document = datasets[parentResource].find(
        (record) =>
          typeof record === "object" &&
          record !== null &&
          (record as Record<string, unknown>).name === resource,
      );
      return Response.json({ data: document ?? {} });
    }
    const records = datasets[resource] ?? emptyResult.data;
    const matches = records.filter((record) => {
      if (typeof record !== "object" || record === null) return false;
      const row = record as Record<string, unknown>;
      const matchesFilter = ([field, operator, value]: unknown[]) =>
        operator === "=" && typeof field === "string" && row[field] === value;
      return isOrQuery ? query.some(matchesFilter) : query.every(matchesFilter);
    });
    return Response.json({ data: matches.slice(0, limit) });
  }) as typeof fetch;
}

export function lookupTestEnv(overrides: Record<string, unknown> = {}) {
  return {
    ENVIRONMENT: "development",
    LOCAL_DEV_AUTH: "true",
    LOCAL_DEV_EMAIL: "tecnico@example.test",
    ERP_API_URL: "https://erp.example.test",
    ERP_API_KEY: "test-only-fake-key",
    ERP_SCHEMA_CONFIRMED: "true",
    ACCESS_TEAM_DOMAIN: "team.example.cloudflareaccess.com",
    ACCESS_AUD: "test-audience",
    INSPECTOR_ALLOWED_EMAILS: "",
    LOOKUP_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response("asset", { status: 200 }) },
    ...overrides,
  };
}
