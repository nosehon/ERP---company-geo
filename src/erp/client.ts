import type { ErpSchema } from "./schema";

export type ErpResource = keyof ErpSchema;
export type ErpFilter = {
  field: string;
  value: string;
  operator?: "=" | "like";
};
export type ErpFilterLogic = "and" | "or";
export type ErpDocument = Record<string, unknown>;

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
    url.searchParams.set("fields", JSON.stringify(fields));
    url.searchParams.set(
      logic === "or" ? "or_filters" : "filters",
      JSON.stringify(
        filters.map(({ field, value, operator = "=" }) => [
          field,
          operator,
          value,
        ]),
      ),
    );
    if (resource === "annex")
      url.searchParams.set("parent", this.options.schema.annex.parentDoctype);
    if (resource === "dynamicLink") url.searchParams.set("parent", "Contact");
    url.searchParams.set("limit_page_length", String(limit));

    let response: Response;
    try {
      const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;
      response = await this.fetcher(url, {
        method: "GET",
        headers: {
          Authorization: `token ${this.apiKey}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: combinedSignal,
      });
    } catch {
      throw new ErpClientError("unavailable");
    }

    if (response.status === 401 || response.status === 403)
      throw new ErpClientError("unauthorized");
    if (!response.ok) throw new ErpClientError("unavailable");

    let parsed: unknown;
    try {
      const raw = await readBoundedBody(response, this.maxResponseBytes);
      parsed = JSON.parse(raw);
    } catch (error) {
      if (error instanceof ErpClientError) throw error;
      throw new ErpClientError("invalid_response");
    }

    if (!isRecord(parsed) || !Array.isArray(parsed.data))
      throw new ErpClientError("invalid_response");
    return parsed.data.map((item) => {
      if (!isRecord(item)) throw new ErpClientError("invalid_response");
      return this.sanitizeDocument(resource, item, fields);
    });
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
    let response: Response;
    try {
      const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;
      response = await this.fetcher(url, {
        method: "GET",
        headers: {
          Authorization: `token ${this.apiKey}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: combinedSignal,
      });
    } catch {
      throw new ErpClientError("unavailable");
    }

    if (response.status === 401 || response.status === 403)
      throw new ErpClientError("unauthorized");
    if (!response.ok) throw new ErpClientError("unavailable");

    let parsed: unknown;
    try {
      parsed = JSON.parse(
        await readBoundedBody(response, this.maxResponseBytes),
      );
    } catch (error) {
      if (error instanceof ErpClientError) throw error;
      throw new ErpClientError("invalid_response");
    }
    if (!isRecord(parsed) || !isRecord(parsed.data))
      throw new ErpClientError("invalid_response");
    return this.sanitizeDocument(resource, parsed.data, fields);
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
