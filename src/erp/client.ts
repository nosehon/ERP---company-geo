import type { ErpSchema } from "./schema";

export type ErpResource = keyof ErpSchema;
export type ErpFilter = {
  field: string;
  value: string;
  operator?: "=" | "like";
};
export type ErpFilterLogic = "and" | "or";
export type ErpDocument = Record<string, unknown>;

type TraceInput =
  | { name: string }
  | {
      fields: string[];
      filters?: string[][];
      or_filters?: string[][];
      limit_page_length: number;
      parent?: string;
    };

export interface ErpRequestTrace {
  doctype: string;
  input: TraceInput;
  duration_ms?: number;
  error?: ErpClientError["kind"];
  method: "GET";
  url: string;
  status: number | null;
  title: string;
  search: string;
  found?: string;
  body?: ErpDocument | ErpDocument[];
}

export class ErpClientError extends Error {
  constructor(
    readonly kind:
      | "not_configured"
      | "unauthorized"
      | "unavailable"
      | "invalid_response",
  ) {
    super(kind);
    this.name = "ErpClientError";
  }
}

const FIELD_KEYS: Record<ErpResource, (schema: ErpSchema) => string[]> = {
  gps: (schema) =>
    Object.values(schema.gps.fields).filter(
      (field): field is string => field !== null,
    ),
  vehicle: (schema) => {
    const { fields } = schema.vehicle;
    return [
      fields.name,
      fields.plate,
      fields.chassis,
      fields.customerCode,
      fields.brand,
      fields.model,
      fields.year,
      fields.originCode,
      fields.status,
      ...fields.gpsRows,
      fields.accessories,
    ].filter((field): field is string => typeof field === "string");
  },
  customer: (schema) =>
    Object.values(schema.customer.fields).filter(
      (field): field is string => field !== null,
    ),
  customerManagement: (schema) =>
    Object.values(schema.customerManagement.fields),
  dynamicLink: (schema) => Object.values(schema.dynamicLink.fields),
  contact: (schema) => {
    const { fields } = schema.contact;
    return [
      fields.name,
      fields.customerCode,
      fields.firstName,
      fields.phones,
      fields.emails,
      fields.primary,
    ].filter((field): field is string => typeof field === "string");
  },
  annex: (schema) => Object.values(schema.annex.fields),
  contract: (schema) => Object.values(schema.contract.fields),
  version: (schema) => Object.values(schema.version.fields),
};

const RESOURCE_TITLES: Record<ErpResource, string> = {
  gps: "GPS",
  vehicle: "Vehículo",
  customer: "Cliente",
  customerManagement: "Gestiones Cliente",
  dynamicLink: "Enlaces de cliente",
  contact: "Contactos",
  annex: "Anexos Contrato",
  contract: "Contrato",
  version: "Versión",
};

const FIELD_TITLES: Record<string, string> = {
  plate: "placa",
  vehicle_plate: "placa",
  imei: "IMEI",
  gps_imei: "IMEI",
  name: "código",
  customer_code: "código de cliente",
  customer_document: "documento",
  customer_name: "nombre de cliente",
  customer_user: "usuario",
  username: "usuario",
  document: "documento",
  document_type: "tipo de documento",
  vehicle_code: "código de vehículo",
  contract_code: "código de contrato",
  gps_code: "código GPS",
  phone: "teléfono",
  email: "correo",
};

export interface ErpClientOptions {
  baseUrl: string | undefined;
  apiKey: string | undefined;
  environment: string | undefined;
  allowInsecureRemoteHttp?: boolean;
  schema: ErpSchema;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
  );
}

function validatedBaseUrl(
  value: string | undefined,
  environment: string | undefined,
  allowInsecureRemoteHttp: boolean,
): URL {
  if (!value) throw new ErpClientError("not_configured");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ErpClientError("not_configured");
  }

  const isLocalDevelopment =
    environment === "development" &&
    (isLocalHostname(url.hostname) || allowInsecureRemoteHttp);
  if (
    (url.protocol !== "https:" && !isLocalDevelopment) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new ErpClientError("not_configured");
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/`;
  return url;
}

async function readBoundedBody(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes)
    throw new ErpClientError("invalid_response");
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ErpClientError("invalid_response");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  record: ErpDocument,
  field: string | null | undefined,
): string | null {
  if (!field) return null;
  const value = record[field];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function digitCount(value: string): number {
  return value.match(/\d/g)?.length ?? 0;
}

function sanitizeFieldValue(
  resource: ErpResource,
  field: string,
  value: unknown,
  schema: ErpSchema,
): unknown {
  if (!Array.isArray(value)) return value;
  let allowed: string[] = [];
  if (resource === "vehicle" && schema.vehicle.fields.gpsRows.includes(field)) {
    allowed = [schema.vehicle.fields.gpsCode, schema.vehicle.fields.gpsImei];
  } else if (resource === "contact" && field === schema.contact.fields.phones) {
    allowed = [schema.contact.fields.phone];
  } else if (resource === "contact" && field === schema.contact.fields.emails) {
    allowed = [schema.contact.fields.email];
  }
  if (allowed.length === 0) return value;
  return value.map((item) => {
    if (!isRecord(item)) return {};
    const sanitized: Record<string, unknown> = {};
    for (const childField of allowed) {
      if (Object.hasOwn(item, childField))
        sanitized[childField] = item[childField];
    }
    return sanitized;
  });
}

export class ErpClient {
  private readonly baseUrl: URL;
  private readonly apiKey: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly requestTraces: ErpRequestTrace[] = [];

  constructor(private readonly options: ErpClientOptions) {
    if (!options.apiKey) throw new ErpClientError("not_configured");
    this.baseUrl = validatedBaseUrl(
      options.baseUrl,
      options.environment,
      options.allowInsecureRemoteHttp === true,
    );
    this.apiKey = options.apiKey;
    this.fetcher = options.fetcher ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 4_000;
    this.maxResponseBytes = options.maxResponseBytes ?? 256 * 1024;
  }

  getRequestTraces(): readonly ErpRequestTrace[] {
    return this.requestTraces;
  }

  private async request<T extends ErpDocument | ErpDocument[]>(
    url: URL,
    resource: ErpResource,
    input: TraceInput,
    search: string,
    signal: AbortSignal | undefined,
    parse: (data: unknown) => T,
  ): Promise<T> {
    const started = Date.now();
    let trace: ErpRequestTrace | undefined;
    if (this.options.environment === "development") {
      trace = {
        method: "GET",
        url: url.toString(),
        doctype: this.options.schema[resource].doctype,
        input,
        title: RESOURCE_TITLES[resource],
        search,
        status: null,
      };
      // Keep dispatch order even when concurrent requests finish out of order.
      this.requestTraces.push(trace);
    }

    let response: Response | undefined;
    try {
      const timeout = AbortSignal.timeout(this.timeoutMs);
      response = await this.fetcher(url, {
        method: "GET",
        headers: {
          Authorization: `token ${this.apiKey}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (trace) trace.status = response.status;
      if (response.status === 401 || response.status === 403)
        throw new ErpClientError("unauthorized");
      if (!response.ok) throw new ErpClientError("unavailable");

      const raw = await readBoundedBody(response, this.maxResponseBytes);
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed)) throw new ErpClientError("invalid_response");
      const data = parse(parsed.data);
      if (trace) {
        trace.found = this.describeFound(resource, data);
        trace.body = Array.isArray(data)
          ? data.map((item) => this.traceDocument(resource, item))
          : this.traceDocument(resource, data);
      }
      return data;
    } catch (error) {
      const failure =
        error instanceof ErpClientError
          ? error
          : new ErpClientError(response ? "invalid_response" : "unavailable");
      if (trace) trace.error = failure.kind;
      throw failure;
    } finally {
      if (trace) trace.duration_ms = Date.now() - started;
    }
  }

  // Version.data can carry changes to unrelated fields, including private values.
  private traceDocument(
    resource: ErpResource,
    document: ErpDocument,
  ): ErpDocument {
    const schema = this.options.schema;
    if (resource === "customerManagement") {
      const { contracts, services } = schema.customerManagement.fields;
      const output = { ...document };
      for (const [key, fields] of [
        [
          contracts,
          [
            "contract_code",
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
        ],
        [services, ["service", "synchronized"]],
      ] as const) {
        const rows = document[key];
        if (Array.isArray(rows))
          output[key] = rows
            .filter(isRecord)
            .map((row) =>
              Object.fromEntries(
                fields
                  .filter(
                    (field) =>
                      Object.hasOwn(row, field) &&
                      (row[field] === null || typeof row[field] !== "object"),
                  )
                  .map((field) => [field, row[field]]),
              ),
            );
      }
      return output;
    }
    if (resource !== "version") return document;
    const key = schema.version.fields.data;
    if (!Object.hasOwn(document, key)) return document;
    const raw = document[key];
    let changes: unknown;
    try {
      changes = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return { ...document, [key]: null };
    }
    if (!isRecord(changes) || !Array.isArray(changes.changed))
      return { ...document, [key]: null };
    const allowed = new Set(FIELD_KEYS.gps(schema));
    const changed = changes.changed.filter(
      (row) =>
        Array.isArray(row) &&
        row.length === 3 &&
        allowed.has(row[0]) &&
        row.every((value) => value === null || typeof value !== "object"),
    );
    return {
      ...document,
      [key]:
        typeof raw === "string" ? JSON.stringify({ changed }) : { changed },
    };
  }

  private describeFound(
    resource: ErpResource,
    data: ErpDocument | ErpDocument[],
  ): string | undefined {
    const first = Array.isArray(data) ? data[0] : data;
    if (!first) return;

    const schema = this.options.schema;
    const values: string[] = [];
    const append = (label: string, value: string | null) => {
      if (value) values.push(`${label}: ${value}`);
    };

    const clientName =
      resource === "customer"
        ? (readString(first, schema.customer.fields.displayName) ??
          readString(first, schema.customer.fields.businessName) ??
          readString(first, schema.customer.fields.name))
        : resource === "customerManagement"
          ? readString(first, schema.customerManagement.fields.customerCode)
          : resource === "contact"
            ? readString(first, schema.contact.fields.customerCode)
            : resource === "vehicle"
              ? readString(first, schema.vehicle.fields.customerCode)
              : null;
    const vehicleName =
      resource === "vehicle"
        ? (readString(first, schema.vehicle.fields.plate) ??
          readString(first, schema.vehicle.fields.name))
        : resource === "gps"
          ? readString(first, schema.gps.fields.vehicleCode)
          : resource === "annex"
            ? readString(first, schema.annex.fields.vehicleCode)
            : null;

    append("Cliente", clientName);
    append("Vehículo", vehicleName);

    if (resource === "gps") {
      const imei = readString(first, schema.gps.fields.imei);
      if (imei)
        append(
          "IMEI",
          `${imei} (${digitCount(imei)} ${digitCount(imei) === 1 ? "dígito" : "dígitos"})`,
        );
    } else if (resource === "vehicle") {
      append("Código", readString(first, schema.vehicle.fields.name));
      append("Placa", readString(first, schema.vehicle.fields.plate));
    } else if (resource === "customer") {
      append("Código", readString(first, schema.customer.fields.name));
      append("Documento", readString(first, schema.customer.fields.document));
    } else if (resource === "contact") {
      append("Contacto", readString(first, schema.contact.fields.firstName));
      append("Código", readString(first, schema.contact.fields.name));
      append("Cliente", readString(first, schema.contact.fields.customerCode));
    } else if (resource === "customerManagement") {
      append(
        "Gestión",
        readString(first, schema.customerManagement.fields.name),
      );
    } else if (resource === "annex") {
      append("Anexo", readString(first, schema.annex.fields.name));
    } else if (resource === "contract") {
      append("Contrato", readString(first, schema.contract.fields.name));
    }

    return values.length > 0 ? values.join(" · ") : undefined;
  }

  async list(
    resource: ErpResource,
    filter: ErpFilter | readonly ErpFilter[],
    requestedFields: readonly string[],
    limit: number,
    signal?: AbortSignal,
    logic: ErpFilterLogic = "and",
  ): Promise<ErpDocument[]> {
    const allowed = new Set(FIELD_KEYS[resource](this.options.schema));
    const fields = [...new Set(requestedFields)];
    const filters = Array.isArray(filter) ? filter : [filter];
    if (
      fields.length === 0 ||
      fields.some((field) => !allowed.has(field)) ||
      filters.length === 0 ||
      filters.length > 10 ||
      filters.some(({ field }) => !allowed.has(field)) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 26
    ) {
      throw new ErpClientError("not_configured");
    }

    const url = new URL(
      `api/resource/${encodeURIComponent(this.options.schema[resource].doctype)}`,
      this.baseUrl,
    );
    const input: TraceInput = {
      fields,
      [logic === "or" ? "or_filters" : "filters"]: filters.map(
        ({ field, value, operator = "=" }) => [field, operator, value],
      ),
      ...(resource === "annex"
        ? { parent: this.options.schema.annex.parentDoctype }
        : {}),
      ...(resource === "dynamicLink" ? { parent: "Contact" } : {}),
      limit_page_length: limit,
    };
    for (const [key, value] of Object.entries(input)) {
      url.searchParams.set(
        key,
        Array.isArray(value) ? JSON.stringify(value) : String(value),
      );
    }

    const search = filters
      .map(({ field, value, operator = "=" }) => {
        const title = FIELD_TITLES[field] ?? field.replaceAll("_", " ");
        const suffix =
          field === this.options.schema.gps.fields.imei
            ? ` (${digitCount(value)} dígitos)`
            : "";
        return `${title}${suffix} ${operator === "like" ? "contiene" : "="} ${value}`;
      })
      .join(logic === "or" ? " o " : " y ");
    return this.request(
      url,
      resource,
      input,
      `Búsqueda por ${search}`,
      signal,
      (data) => {
        if (!Array.isArray(data)) throw new ErpClientError("invalid_response");
        return data.map((item) => {
          if (!isRecord(item)) throw new ErpClientError("invalid_response");
          return this.sanitizeDocument(resource, item, fields);
        });
      },
    );
  }

  async get(
    resource: ErpResource,
    name: string,
    requestedFields: readonly string[],
    signal?: AbortSignal,
  ): Promise<ErpDocument> {
    const allowed = new Set(FIELD_KEYS[resource](this.options.schema));
    const fields = [...new Set(requestedFields)];
    if (
      !name ||
      fields.length === 0 ||
      fields.some((field) => !allowed.has(field))
    ) {
      throw new ErpClientError("not_configured");
    }

    const url = new URL(
      `api/resource/${encodeURIComponent(this.options.schema[resource].doctype)}/${encodeURIComponent(name)}`,
      this.baseUrl,
    );
    return this.request(
      url,
      resource,
      { name },
      `Código ${name}`,
      signal,
      (data) => {
        if (!isRecord(data)) throw new ErpClientError("invalid_response");
        return this.sanitizeDocument(resource, data, fields);
      },
    );
  }

  private sanitizeDocument(
    resource: ErpResource,
    item: ErpDocument,
    fields: readonly string[],
  ): ErpDocument {
    const sanitized: ErpDocument = {};
    for (const field of fields) {
      if (Object.hasOwn(item, field)) {
        sanitized[field] = sanitizeFieldValue(
          resource,
          field,
          item[field],
          this.options.schema,
        );
      }
    }
    return sanitized;
  }
}
