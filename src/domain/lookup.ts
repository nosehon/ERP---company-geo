import {
  type ErpClient,
  ErpClientError,
  type ErpDocument,
  type ErpFilter,
  type ErpFilterLogic,
  type ErpResource,
} from "../erp/client";
import type { ErpSchema } from "../erp/schema";
import type { SearchInput } from "./input";

export type LookupStatus =
  | "available"
  | "assigned"
  | "inactive"
  | "found"
  | "unknown"
  | "not_found"
  | "partial"
  | "unavailable";

export interface LookupResponse {
  status: LookupStatus;
  consulted_at: string;
  from_cache: false;
  resource: Record<string, unknown> | null;
  conflicts: Record<string, unknown>[];
  warnings: string[];
  truncated?: {
    contacts?: boolean;
    vehicles?: boolean;
    contracts?: boolean;
    customerManagements?: boolean;
  };
}

const MAX_CONTACTS = 10;
const MAX_VEHICLES = 10;
const MAX_CONTRACTS = 5;
const MAX_CUSTOMER_MANAGEMENTS = 10;
const OVERALL_TIMEOUT_MS = 9_000;
const PARTIAL_WARNINGS = new Set([
  "customer_lookup_failed",
  "contract_lookup_failed",
  "annex_lookup_failed",
  "contract_not_resolved",
  "contract_parent_missing",
  "duplicate_contract_records",
  "vehicle_lookup_failed",
  "vehicle_not_resolved",
  "duplicate_vehicle_records",
  "contacts_lookup_failed",
  "contact_detail_lookup_failed",
  "fleet_lookup_failed",
  "customer_management_lookup_failed",
  "vehicle_gps_relationship_unconfirmed",
  "installed_gps_lookup_failed",
]);

function schemaFields(fields: object, omittedKeys: string[] = []): string[] {
  return Object.entries(fields)
    .filter(([key]) => !omittedKeys.includes(key))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter(
      (value): value is string => typeof value === "string" && value.length > 0,
    );
}

function readString(
  document: ErpDocument,
  field: string | null,
): string | null {
  if (!field) return null;
  const value = document[field];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readRawString(document: ErpDocument, field: string): string | null {
  const value = document[field];
  return typeof value === "string" && value.trim() ? value : null;
}

function normalizeImei(value: string): string {
  return value.replace(/\s+/g, "");
}

function imeiDiagnostics(raw: string | null) {
  const normalized = raw === null ? null : normalizeImei(raw);
  const digitCount = normalized?.match(/\d/g)?.length ?? 0;
  const formatValid = normalized !== null && /^\d{14,16}$/.test(normalized);
  const issues: string[] = [];
  if (raw !== null && raw !== raw.trim())
    issues.push("Espacios al inicio o al final");
  if (raw !== null && /\s/.test(raw.trim()))
    issues.push("Espacios dentro del IMEI");
  if (normalized !== null && /\D/.test(normalized))
    issues.push("Caracteres no numéricos");
  if (normalized !== null && digitCount < 14)
    issues.push("Menos de 14 dígitos");
  if (normalized !== null && digitCount > 16) issues.push("Más de 16 dígitos");
  return {
    imei: formatValid ? normalized : raw?.trim() || null,
    stored_imei: raw,
    normalized_imei: normalized,
    imei_digit_count: digitCount,
    imei_format_valid: formatValid,
    imei_issues: issues.join("; "),
  };
}

function readChildRows(
  document: ErpDocument,
  tableFields: readonly string[],
): ErpDocument[] {
  const rows: ErpDocument[] = [];
  for (const field of tableFields) {
    const value = document[field];
    if (!Array.isArray(value)) continue;
    for (const row of value) {
      if (typeof row === "object" && row !== null && !Array.isArray(row)) {
        rows.push(row as ErpDocument);
      }
    }
  }
  return rows;
}

function mappedStatus(
  raw: string | null,
  activeValues: readonly string[],
  inactiveValues: readonly string[],
): "active" | "inactive" | "unknown" {
  if (!raw) return "unknown";
  const normalized = raw.trim().toLocaleLowerCase();
  if (
    activeValues.some(
      (value) => value.trim().toLocaleLowerCase() === normalized,
    )
  )
    return "active";
  if (
    inactiveValues.some(
      (value) => value.trim().toLocaleLowerCase() === normalized,
    )
  )
    return "inactive";
  return "unknown";
}

function mappedBoolean(
  document: ErpDocument,
  field: string | null,
): boolean | null {
  if (!field || !Object.hasOwn(document, field)) return null;
  const value = document[field];
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  if (typeof value === "string") {
    if (["1", "true", "yes", "si"].includes(value.trim().toLowerCase()))
      return true;
    if (["0", "false", "no"].includes(value.trim().toLowerCase())) return false;
  }
  return null;
}

function response(
  status: LookupStatus,
  resource: Record<string, unknown> | null,
  conflicts: Record<string, unknown>[] = [],
  warnings: string[] = [],
): LookupResponse {
  return {
    status: warnings.some((warning) => PARTIAL_WARNINGS.has(warning))
      ? "partial"
      : status,
    consulted_at: new Date().toISOString(),
    from_cache: false,
    resource,
    conflicts,
    warnings: [...new Set(warnings)],
  };
}

function classifyErpError(error: unknown): never {
  if (error instanceof ErpClientError) throw error;
  throw new ErpClientError("unavailable");
}

function changedFields(data: unknown): Map<string, [unknown, unknown]> {
  let parsed = data;
  if (typeof data === "string") {
    try {
      parsed = JSON.parse(data);
    } catch {
      return new Map();
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return new Map();
  const changed = (parsed as Record<string, unknown>).changed;
  if (!Array.isArray(changed)) return new Map();
  const fields = new Map<string, [unknown, unknown]>();
  for (const item of changed) {
    if (
      Array.isArray(item) &&
      typeof item[0] === "string" &&
      item.length >= 3
    ) {
      fields.set(item[0], [item[1], item[2]]);
    }
  }
  return fields;
}

function isAssigned(value: unknown): boolean {
  if (value === true || value === 1) return true;
  return (
    typeof value === "string" &&
    ["1", "true", "yes", "si"].includes(value.trim().toLowerCase())
  );
}

export class LookupService {
  private readonly deadlineSignal = AbortSignal.timeout(OVERALL_TIMEOUT_MS);

  constructor(
    private readonly client: ErpClient,
    private readonly schema: ErpSchema,
  ) {}

  async lookup(input: SearchInput): Promise<LookupResponse> {
    if (input.type === "gps")
      return input.identifier === "imei"
        ? this.byImei(input.value)
        : this.byGpsCode(input.value);
    if (input.type === "imei") return this.byImei(input.value);
    if (input.type === "gps_code") return this.byGpsCode(input.value);
    if (input.type === "plate") return this.byPlate(input.value);
    if (input.type === "client") return this.byClient(input.value);
    return this.byDocument(input.documentType, input.value);
  }

  private async list(
    resource: ErpResource,
    field: string,
    value: string,
    fields: string[],
    limit: number,
  ): Promise<ErpDocument[]> {
    return this.client.list(
      resource,
      { field, value },
      fields,
      limit,
      this.deadlineSignal,
    );
  }

  private async listWhere(
    resource: ErpResource,
    filters: readonly ErpFilter[],
    fields: string[],
    limit: number,
    logic: ErpFilterLogic = "and",
  ): Promise<ErpDocument[]> {
    return this.client.list(
      resource,
      filters,
      fields,
      limit,
      this.deadlineSignal,
      logic,
    );
  }

  private async optional<T>(
    warning: string,
    work: () => Promise<T>,
    warnings: string[],
  ): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof ErpClientError) {
        warnings.push(warning);
        return null;
      }
      classifyErpError(error);
    }
  }

  private async byImei(imei: string): Promise<LookupResponse> {
    return this.byGpsIdentifier("imei", imei);
  }

  private async byGpsCode(code: string): Promise<LookupResponse> {
    return this.byGpsIdentifier("name", code);
  }

  private async byGpsIdentifier(
    identifier: "imei" | "name",
    value: string,
  ): Promise<LookupResponse> {
    const gps = this.schema.gps;
    const documents = await this.list(
      "gps",
      gps.fields[identifier],
      value,
      schemaFields(gps.fields),
      2,
    );
    if (documents.length === 0) return response("not_found", null);
    if (documents.length > 1) {
      return response(
        "partial",
        { type: "gps", [identifier]: value },
        [],
        ["duplicate_primary_records"],
      );
    }

    const record = documents[0];
    const imei =
      readString(record, gps.fields.imei) ??
      (identifier === "imei" ? value : null);
    const imeiDiagnosticsResult = imeiDiagnostics(
      readRawString(record, gps.fields.imei) ?? imei,
    );
    const vehicleCode = readString(record, gps.fields.vehicleCode);
    const rawState = mappedStatus(
      readString(record, gps.fields.status),
      gps.availableValues,
      gps.inactiveValues,
    );
    const assignedFlag = mappedBoolean(record, gps.fields.assigned);
    const imeiRecommendation = !imeiDiagnosticsResult.imei_format_valid
      ? `El IMEI no tiene un formato válido (${imeiDiagnosticsResult.imei_digit_count} dígitos). Verifica la etiqueta del equipo y corrige el campo IMEI del registro GPS en ERPNext.`
      : imeiDiagnosticsResult.imei_issues
        ? `El IMEI tiene ${imeiDiagnosticsResult.imei_digit_count} dígitos válidos, pero está guardado con espacios u otros detalles de formato. Corrige el campo IMEI del registro GPS en ERPNext.`
        : assignedFlag === false
          ? `IMEI válido (${imeiDiagnosticsResult.imei_digit_count} dígitos). El GPS está libre y no requiere corrección.`
          : `IMEI válido (${imeiDiagnosticsResult.imei_digit_count} dígitos).`;
    const warnings: string[] = [];
    let vehicle: Record<string, unknown> | null = null;
    let previousVehicle: Record<string, unknown> | null = null;
    let previousAssignment: Record<string, unknown> | null = null;
    let previousVehicleCode: string | null = null;
    let customer: Record<string, unknown> | null = null;
    let contracts: Record<string, unknown>[] = [];
    let annexes: Record<string, unknown>[] = [];
    let vehicleState: "active" | "inactive" | "unknown" = "unknown";
    let vehicleGpsLinked = false;
    let annexRows: Record<string, unknown>[] | null = null;
    let contractRecords: Record<string, unknown>[] = [];

    if (vehicleCode && assignedFlag !== false) {
      const vehicleFields = schemaFields(this.schema.vehicle.fields, [
        "gpsCode",
        "gpsImei",
        "accessories",
      ]);
      const vehicleRows = await this.optional(
        "vehicle_lookup_failed",
        () =>
          this.client
            .get("vehicle", vehicleCode, vehicleFields, this.deadlineSignal)
            .then((vehicleRecord) => [vehicleRecord]),
        warnings,
      );
      const vehicleRecord = vehicleRows?.[0];
      if (vehicleRows && vehicleRows.length > 1)
        warnings.push("duplicate_vehicle_records");
      if (vehicleRecord) {
        vehicle = this.vehicleView(vehicleRecord);
        const gpsName = readString(record, gps.fields.name);
        vehicleGpsLinked = readChildRows(
          vehicleRecord,
          this.schema.vehicle.fields.gpsRows,
        ).some(
          (row) =>
            (gpsName !== null &&
              readString(row, this.schema.vehicle.fields.gpsCode) ===
                gpsName) ||
            (imei !== null &&
              readString(row, this.schema.vehicle.fields.gpsImei) === imei),
        );
        if (vehicleRows?.length === 1) {
          vehicleState = mappedStatus(
            readString(vehicleRecord, this.schema.vehicle.fields.status),
            this.schema.vehicle.activeValues,
            this.schema.vehicle.inactiveValues,
          );
        }
        const customerCode = readString(
          vehicleRecord,
          this.schema.vehicle.fields.customerCode,
        );
        if (customerCode) {
          const customerRows = await this.optional(
            "customer_lookup_failed",
            () =>
              this.list(
                "customer",
                this.schema.customer.fields.name,
                customerCode,
                schemaFields(this.schema.customer.fields),
                2,
              ),
            warnings,
          );
          if (customerRows?.[0]) customer = this.customerView(customerRows[0]);
        }
      } else if (vehicleRows) {
        warnings.push("vehicle_not_resolved");
      }

      annexRows = await this.optional(
        "annex_lookup_failed",
        () =>
          this.list(
            "annex",
            this.schema.annex.fields.vehicleCode,
            vehicleCode,
            schemaFields(this.schema.annex.fields),
            MAX_CONTRACTS + 1,
          ),
        warnings,
      );
      if (annexRows)
        annexes = annexRows
          .slice(0, MAX_CONTRACTS)
          .map((row) => this.annexView(row));
      if (annexRows && annexRows.length > MAX_CONTRACTS)
        warnings.push("contracts_truncated");
      contractRecords = await this.resolveContracts(
        annexRows?.slice(0, MAX_CONTRACTS) ?? [],
        warnings,
      );
      contracts = contractRecords.map((row) => this.contractView(row));
    } else if (assignedFlag === false) {
      const versionFields = this.schema.version.fields;
      const versionRows = await this.optional(
        "gps_history_lookup_failed",
        () =>
          this.list(
            "version",
            versionFields.docname,
            readString(record, gps.fields.name) ?? value,
            [
              versionFields.docname,
              versionFields.owner,
              versionFields.creation,
              versionFields.data,
            ],
            20,
          ),
        warnings,
      );
      const release = (versionRows ?? [])
        .map((row) => ({
          row,
          changes: changedFields(row[versionFields.data]),
        }))
        .filter(({ changes }) => {
          const assignedChange = changes.get(gps.fields.assigned ?? "");
          return (
            assignedChange !== undefined &&
            isAssigned(assignedChange[0]) &&
            !isAssigned(assignedChange[1])
          );
        })
        .sort((left, right) =>
          (readString(right.row, versionFields.creation) ?? "").localeCompare(
            readString(left.row, versionFields.creation) ?? "",
          ),
        )[0];
      const releasedVehicleCode = release?.changes.get(
        gps.fields.vehicleCode,
      )?.[0];
      previousVehicleCode =
        typeof releasedVehicleCode === "string" && releasedVehicleCode.trim()
          ? releasedVehicleCode.trim()
          : vehicleCode;
      if (release) {
        previousAssignment = {
          changed_at: readString(release.row, versionFields.creation),
          changed_by: readString(release.row, versionFields.owner),
        };
      }

      if (previousVehicleCode) {
        const historicVehicleCode = previousVehicleCode;
        const previousVehicleRows = await this.optional(
          "vehicle_lookup_failed",
          () =>
            this.client
              .get(
                "vehicle",
                historicVehicleCode,
                schemaFields(this.schema.vehicle.fields, [
                  "gpsCode",
                  "gpsImei",
                  "accessories",
                ]),
                this.deadlineSignal,
              )
              .then((vehicleRecord) => [vehicleRecord]),
          warnings,
        );
        if (previousVehicleRows?.[0]) {
          previousVehicle = {
            ...this.vehicleView(previousVehicleRows[0]),
            installed_gps: [],
          };
        }
      }
      if (previousAssignment)
        previousAssignment.vehicle_code = previousVehicleCode;
    }

    const linkedAssignment = Boolean(vehicleCode) && assignedFlag !== false;
    const activeContractNames = new Set(
      contractRecords
        .filter(
          (row) =>
            mappedStatus(
              readString(row, this.schema.contract.fields.status),
              this.schema.contract.activeValues,
              this.schema.contract.inactiveValues,
            ) === "active",
        )
        .map((row) => readString(row, this.schema.contract.fields.name))
        .filter((name): name is string => Boolean(name)),
    );
    const activeAnnex =
      annexRows
        ?.slice(0, MAX_CONTRACTS)
        .some(
          (row) =>
            mappedStatus(
              readString(row, this.schema.annex.fields.status),
              this.schema.annex.activeValues,
              this.schema.annex.inactiveValues,
            ) === "active" &&
            activeContractNames.has(
              readString(row, this.schema.annex.fields.parent) ?? "",
            ),
        ) ?? false;
    const assignmentConfirmed =
      assignedFlag === true ||
      (assignedFlag === null &&
        ((vehicleState === "active" && vehicleGpsLinked) || activeAnnex));
    const status: LookupStatus = assignmentConfirmed
      ? "assigned"
      : assignedFlag === false
        ? rawState === "inactive"
          ? "inactive"
          : "available"
        : linkedAssignment
          ? rawState === "inactive"
            ? "inactive"
            : "unknown"
          : rawState === "inactive"
            ? "inactive"
            : rawState === "active"
              ? "available"
              : "unknown";

    const resource = {
      type: "gps",
      name:
        readString(record, gps.fields.name) ??
        (identifier === "name" ? value : null),
      ...imeiDiagnosticsResult,
      sim: readString(record, gps.fields.sim),
      gsm: readString(record, gps.fields.gsm),
      status: readString(record, gps.fields.status),
      assigned: assignedFlag,
      imei_check: imeiDiagnosticsResult.imei_format_valid
        ? "Formato de IMEI válido"
        : "Formato de IMEI inválido",
      imei_recommendation: imeiRecommendation,
      previous_vehicle_code:
        assignedFlag === false ? previousVehicleCode : null,
      previous_assignment: previousAssignment,
      audit: {
        owner: readString(record, gps.fields.owner),
        modified_by: readString(record, gps.fields.modifiedBy),
        modified: readString(record, gps.fields.modified),
      },
      vehicle,
      previous_vehicle: previousVehicle,
      customer,
      contracts,
      annexes,
    };
    const hasAssignmentConflict =
      assignmentConfirmed || (assignedFlag === null && linkedAssignment);
    const conflicts = hasAssignmentConflict
      ? [
          {
            type: "vehicle_assignment",
            active: assignmentConfirmed,
            vehicle_code: vehicleCode,
            vehicle,
            contracts,
            annexes,
            audit: {
              owner: readString(record, gps.fields.owner),
              modified_by: readString(record, gps.fields.modifiedBy),
              modified: readString(record, gps.fields.modified),
            },
          },
        ]
      : [];

    if (gps.fields.status && rawState === "unknown")
      warnings.push("gps_status_unconfirmed_or_unknown");
    if (linkedAssignment && assignedFlag === null && !assignmentConfirmed)
      warnings.push("vehicle_assignment_state_unconfirmed");
    const result = response(status, resource, conflicts, warnings);
    if (annexRows && annexRows.length > MAX_CONTRACTS)
      result.truncated = { contracts: true };
    return result;
  }

  private async byPlate(plate: string): Promise<LookupResponse> {
    const vehicleSchema = this.schema.vehicle;
    const documents = await this.list(
      "vehicle",
      vehicleSchema.fields.plate,
      plate,
      [vehicleSchema.fields.name, vehicleSchema.fields.plate],
      2,
    );
    if (documents.length === 0) return response("not_found", null);
    if (documents.length > 1) {
      return response(
        "partial",
        { type: "vehicle", plate },
        [],
        ["duplicate_primary_records"],
      );
    }

    const warnings: string[] = [];
    const detailedRecord = await this.optional(
      "vehicle_lookup_failed",
      () =>
        this.client.get(
          "vehicle",
          readString(documents[0], vehicleSchema.fields.name) ?? "",
          schemaFields(vehicleSchema.fields, [
            "gpsCode",
            "gpsImei",
            "accessories",
          ]),
          this.deadlineSignal,
        ),
      warnings,
    );
    const record = detailedRecord ?? documents[0];
    const childRows = readChildRows(record, vehicleSchema.fields.gpsRows);
    const installedGps = await Promise.all(
      childRows
        .slice(0, 5)
        .map((row) =>
          this.analyzeInstalledGps(
            row,
            warnings,
            readString(record, vehicleSchema.fields.name),
          ),
        ),
    );
    if (vehicleSchema.fields.gpsRows.length === 0) {
      warnings.push("vehicle_gps_relationship_unconfirmed");
    } else if (installedGps.length === 0) {
      warnings.push("vehicle_has_no_installed_gps");
    }

    const customerCode = readString(record, vehicleSchema.fields.customerCode);
    let customer: Record<string, unknown> | null = null;
    if (customerCode) {
      const rows = await this.optional(
        "customer_lookup_failed",
        () =>
          this.list(
            "customer",
            this.schema.customer.fields.name,
            customerCode,
            schemaFields(this.schema.customer.fields),
            2,
          ),
        warnings,
      );
      if (rows?.[0]) customer = this.customerView(rows[0]);
    }

    const annexRows = await this.optional(
      "annex_lookup_failed",
      () =>
        this.list(
          "annex",
          this.schema.annex.fields.vehicleCode,
          readString(record, vehicleSchema.fields.name) ?? "",
          schemaFields(this.schema.annex.fields),
          MAX_CONTRACTS + 1,
        ),
      warnings,
    );
    const annexes =
      annexRows?.slice(0, MAX_CONTRACTS).map((row) => this.annexView(row)) ??
      [];
    if (annexRows && annexRows.length > MAX_CONTRACTS)
      warnings.push("contracts_truncated");
    const contractRecords = await this.resolveContracts(
      annexRows?.slice(0, MAX_CONTRACTS) ?? [],
      warnings,
    );
    const contracts = contractRecords.map((row) => this.contractView(row));
    const resolvedPlate =
      readString(record, vehicleSchema.fields.plate) ?? plate;

    const result = response(
      "unknown",
      {
        type: "vehicle",
        name: readString(record, vehicleSchema.fields.name),
        plate: resolvedPlate,
        vehicle_character_count: resolvedPlate.length,
        chassis: readString(record, vehicleSchema.fields.chassis),
        brand:
          annexes[0]?.brand ?? readString(record, vehicleSchema.fields.brand),
        model:
          annexes[0]?.model ?? readString(record, vehicleSchema.fields.model),
        year: annexes[0]?.year ?? readString(record, vehicleSchema.fields.year),
        status: readString(record, vehicleSchema.fields.status),
        origin_code: readString(record, vehicleSchema.fields.originCode),
        customer,
        installed_gps: installedGps,
        contracts,
        annexes,
      },
      [],
      warnings,
    );
    if (annexRows && annexRows.length > MAX_CONTRACTS)
      result.truncated = { contracts: true };
    return result;
  }

  private async byDocument(
    documentType: "DNI" | "RUC",
    documentValue: string,
  ): Promise<LookupResponse> {
    return this.byClient(documentValue, documentType);
  }

  private async analyzeInstalledGps(
    row: ErpDocument,
    warnings: string[],
    vehicleCode: string | null,
  ): Promise<Record<string, unknown>> {
    const gpsCode = readString(row, this.schema.vehicle.fields.gpsCode);
    const diagnostics = imeiDiagnostics(
      readRawString(row, this.schema.vehicle.fields.gpsImei),
    );
    const normalizedImei =
      typeof diagnostics.normalized_imei === "string" &&
      /^\d{14,16}$/.test(diagnostics.normalized_imei)
        ? diagnostics.normalized_imei
        : null;
    let gpsRecords: ErpDocument[] | null = null;
    const lookupWarnings: string[] = [];
    if (gpsCode) {
      gpsRecords = await this.optional(
        "installed_gps_lookup_failed",
        () =>
          this.list(
            "gps",
            this.schema.gps.fields.name,
            gpsCode,
            schemaFields(this.schema.gps.fields),
            2,
          ),
        lookupWarnings,
      );
    }
    if ((!gpsRecords || gpsRecords.length === 0) && normalizedImei) {
      const imeiLookupWarnings: string[] = [];
      gpsRecords = await this.optional(
        "installed_gps_lookup_failed",
        () =>
          this.list(
            "gps",
            this.schema.gps.fields.imei,
            normalizedImei,
            schemaFields(this.schema.gps.fields),
            2,
          ),
        imeiLookupWarnings,
      );
      if ((!gpsRecords || gpsRecords.length === 0) && imeiLookupWarnings.length)
        lookupWarnings.push(...imeiLookupWarnings);
    }
    if ((!gpsRecords || gpsRecords.length === 0) && lookupWarnings.length)
      warnings.push("installed_gps_lookup_failed");

    let imeiCheck = "No se pudo validar en ERP";
    if (gpsRecords) {
      const codeMatch = gpsRecords.find(
        (gps) =>
          gpsCode !== null &&
          readString(gps, this.schema.gps.fields.name) === gpsCode,
      );
      const imeiMatch = normalizedImei
        ? gpsRecords.find((gps) => {
            const erpImei = readString(gps, this.schema.gps.fields.imei);
            return (
              erpImei !== null && normalizeImei(erpImei) === normalizedImei
            );
          })
        : undefined;
      if (codeMatch) {
        const erpImei = readString(codeMatch, this.schema.gps.fields.imei);
        imeiCheck = !normalizedImei
          ? "Código GPS encontrado; IMEI ausente o inválido"
          : erpImei !== null && normalizeImei(erpImei) === normalizedImei
            ? "Coincide con ERP (ignorando espacios)"
            : "Código GPS encontrado, pero el IMEI no coincide";
      } else if (imeiMatch && gpsCode) {
        imeiCheck = "IMEI coincide, pero el código GPS no coincide";
      } else if (imeiMatch) {
        imeiCheck = "IMEI coincide con ERP (ignorando espacios)";
      } else {
        imeiCheck = "No se encontró coincidencia en ERP";
      }
    }

    let recommendation: string;
    const vehicleReference = vehicleCode
      ? `Vehiculo V2 ${vehicleCode}`
      : "el vehículo";
    if (
      imeiCheck === "Coincide con ERP (ignorando espacios)" &&
      diagnostics.imei_issues
    ) {
      recommendation = `En ERPNext, abre ${vehicleReference} y corrige la fila de tb_gps: quita los espacios de gps_imei y guarda ${normalizedImei}. Luego vuelve a consultar.`;
    } else if (imeiCheck.includes("no coincide")) {
      recommendation = `En ERPNext, verifica qué GPS está instalado y actualiza gps_code y gps_imei en la fila de tb_gps de ${vehicleReference} para que correspondan al equipo correcto. Confirma los datos en la etiqueta del GPS antes de guardar.`;
    } else if (imeiCheck.includes("inválido")) {
      recommendation = `Verifica el IMEI en la etiqueta del equipo y corrige gps_imei en tb_gps de ${vehicleReference}. No completes ni inventes dígitos; guarda el valor confirmado y vuelve a consultar.`;
    } else if (imeiCheck === "No se encontró coincidencia en ERP") {
      recommendation = `Confirma gps_code y gps_imei con la etiqueta del equipo. Corrige la fila de tb_gps de ${vehicleReference}; si el GPS no existe en ERPNext, sincronízalo o regístralo antes de volver a consultar.`;
    } else if (imeiCheck === "No se pudo validar en ERP") {
      recommendation =
        "Reintenta la consulta cuando ERPNext esté disponible. No cambies la fila de GPS hasta poder confirmar los datos.";
    } else {
      recommendation =
        "No se requiere corrección: el IMEI tiene formato válido y coincide con el registro GPS de ERPNext.";
    }

    return {
      code: gpsCode,
      ...diagnostics,
      imei_check: imeiCheck,
      imei_recommendation: recommendation,
    };
  }

  private async byClient(
    query: string,
    documentType?: "DNI" | "RUC",
  ): Promise<LookupResponse> {
    const customerSchema = this.schema.customer;
    const fields = schemaFields(customerSchema.fields);
    const exactDocument = documentType !== undefined;
    const normalizedQuery = query.toUpperCase();
    let customers: ErpDocument[];
    if (exactDocument) {
      customers = await this.listWhere(
        "customer",
        [
          { field: customerSchema.fields.document, value: query },
          { field: customerSchema.fields.documentType, value: documentType },
        ],
        fields,
        10,
      );
    } else {
      const exactFields = /^CLI-\d+$/.test(normalizedQuery)
        ? [customerSchema.fields.name, customerSchema.fields.document]
        : /^\d{8,11}$/.test(query)
          ? [customerSchema.fields.document]
          : [];
      const searchFields = exactFields.length
        ? exactFields.map((field) => ({ field, value: query }))
        : [
            customerSchema.fields.name,
            customerSchema.fields.document,
            customerSchema.fields.businessName,
            customerSchema.fields.displayName,
            customerSchema.fields.username,
            customerSchema.fields.businessNameGe,
          ].map((field) => ({
            field,
            value: `%${query}%`,
            operator: "like" as const,
          }));
      const resultSets = await Promise.all(
        searchFields.map((filter) =>
          this.client.list("customer", filter, fields, 10, this.deadlineSignal),
        ),
      );
      const unique = new Map<string, ErpDocument>();
      for (const resultSet of resultSets) {
        for (const customer of resultSet) {
          const name = readString(customer, customerSchema.fields.name);
          if (name) unique.set(name, customer);
        }
      }
      customers = [...unique.values()];
    }
    if (customers.length === 0) return response("not_found", null);
    if (customers.length > 1 && !exactDocument) {
      return response(
        "partial",
        {
          type: "customer",
          query,
          matches: customers.map((customer) => this.customerSummary(customer)),
        },
        [],
        ["multiple_customer_matches"],
      );
    }
    if (customers.length > 1) {
      return response(
        "partial",
        { type: "customer", document_type: documentType },
        [],
        ["duplicate_primary_records"],
      );
    }

    const customer = customers[0];
    const customerName = readString(customer, customerSchema.fields.name);
    const customerCode =
      readString(customer, customerSchema.fields.document) ?? query;
    const resolvedDocumentType =
      readString(customer, customerSchema.fields.documentType) ?? documentType;
    const warnings: string[] = [];
    const [links, directContacts, vehicles, managementRows] = await Promise.all(
      [
        customerName
          ? this.optional(
              "contacts_lookup_failed",
              () =>
                this.listWhere(
                  "dynamicLink",
                  [
                    {
                      field: this.schema.dynamicLink.fields.linkName,
                      value: customerName,
                    },
                    {
                      field: this.schema.dynamicLink.fields.linkDoctype,
                      value: this.schema.customer.doctype,
                    },
                    {
                      field: this.schema.dynamicLink.fields.parentType,
                      value: this.schema.contact.doctype,
                    },
                  ],
                  schemaFields(this.schema.dynamicLink.fields),
                  MAX_CONTACTS + 1,
                ),
              warnings,
            )
          : Promise.resolve(null),
        customerName
          ? this.optional(
              "contacts_lookup_failed",
              () =>
                this.list(
                  "contact",
                  this.schema.contact.fields.customerCode,
                  customerName,
                  [
                    this.schema.contact.fields.name,
                    this.schema.contact.fields.customerCode,
                    this.schema.contact.fields.firstName,
                  ],
                  MAX_CONTACTS + 1,
                ),
              warnings,
            )
          : Promise.resolve(null),
        this.optional(
          "fleet_lookup_failed",
          () =>
            this.list(
              "vehicle",
              this.schema.vehicle.fields.customerCode,
              customerName ?? customerCode,
              [
                this.schema.vehicle.fields.name,
                this.schema.vehicle.fields.plate,
                this.schema.vehicle.fields.customerCode,
                this.schema.vehicle.fields.originCode,
              ].filter((field): field is string => field !== null),
              MAX_VEHICLES + 1,
            ),
          warnings,
        ),
        customerName
          ? this.optional(
              "customer_management_lookup_failed",
              () =>
                this.list(
                  "customerManagement",
                  this.schema.customerManagement.fields.customerCode,
                  customerName,
                  [
                    this.schema.customerManagement.fields.name,
                    this.schema.customerManagement.fields.customerCode,
                    this.schema.customerManagement.fields.customerDocumentType,
                    this.schema.customerManagement.fields.customerDocument,
                    this.schema.customerManagement.fields.customerName,
                    this.schema.customerManagement.fields.endpointOrigin,
                    this.schema.customerManagement.fields.isRedsatelCustomer,
                    this.schema.customerManagement.fields.businessCode,
                    this.schema.customerManagement.fields.businessName,
                    this.schema.customerManagement.fields.primaryContactName,
                    this.schema.customerManagement.fields.primaryContactNumber,
                    this.schema.customerManagement.fields.lastModificationTime,
                  ],
                  MAX_CUSTOMER_MANAGEMENTS + 1,
                ),
              warnings,
            )
          : Promise.resolve(null),
      ],
    );

    const contactLinks = (links ?? []).filter(
      (link) =>
        readString(link, this.schema.dynamicLink.fields.linkDoctype) ===
          this.schema.customer.doctype &&
        readString(link, this.schema.dynamicLink.fields.parentType) ===
          this.schema.contact.doctype,
    );
    const contactNames = contactLinks
      .map((link) => readString(link, this.schema.dynamicLink.fields.parent))
      .filter((name): name is string => Boolean(name));
    const directContactNames = (directContacts ?? [])
      .map((contact) => readString(contact, this.schema.contact.fields.name))
      .filter((name): name is string => Boolean(name));
    const uniqueContactNames = [
      ...new Set([...contactNames, ...directContactNames]),
    ].slice(0, MAX_CONTACTS + 1);
    const contacts = await Promise.all(
      uniqueContactNames.slice(0, MAX_CONTACTS).map(async (name) => {
        const rows = await this.optional(
          "contact_detail_lookup_failed",
          () =>
            this.client
              .get(
                "contact",
                name,
                schemaFields(this.schema.contact.fields, ["phone", "email"]),
                this.deadlineSignal,
              )
              .then((contact) => [contact]),
          warnings,
        );
        return rows?.[0] ? this.contactView(rows[0]) : null;
      }),
    );
    const fleetRecords = (
      await Promise.all(
        (vehicles ?? []).slice(0, MAX_VEHICLES).map(async (vehicle) => {
          const name = readString(vehicle, this.schema.vehicle.fields.name);
          if (!name) return vehicle;
          return (
            (await this.optional(
              "vehicle_lookup_failed",
              () =>
                this.client.get(
                  "vehicle",
                  name,
                  schemaFields(this.schema.vehicle.fields, [
                    "gpsCode",
                    "gpsImei",
                    "accessories",
                  ]),
                  this.deadlineSignal,
                ),
              warnings,
            )) ?? vehicle
          );
        }),
      )
    ).slice(0, MAX_VEHICLES);
    const fleetVehicleNames = fleetRecords
      .map((vehicle) => readString(vehicle, this.schema.vehicle.fields.name))
      .filter((name): name is string => Boolean(name));
    const fleetAnnexResults = fleetVehicleNames.length
      ? await Promise.all(
          fleetRecords.map((vehicle) => {
            const originCode = readString(
              vehicle,
              this.schema.vehicle.fields.originCode,
            );
            const plate = readString(vehicle, this.schema.vehicle.fields.plate);
            const vehicleCode = readString(
              vehicle,
              this.schema.vehicle.fields.name,
            );
            const filters =
              originCode && plate
                ? [
                    {
                      field: this.schema.annex.fields.parent,
                      value: originCode,
                    },
                    {
                      field: this.schema.annex.fields.vehiclePlate,
                      value: plate,
                    },
                  ]
                : vehicleCode
                  ? [
                      {
                        field: this.schema.annex.fields.vehicleCode,
                        value: vehicleCode,
                      },
                    ]
                  : [];
            if (filters.length === 0) return Promise.resolve([]);
            return this.optional(
              "annex_lookup_failed",
              () =>
                this.listWhere(
                  "annex",
                  filters,
                  schemaFields(this.schema.annex.fields),
                  MAX_CONTRACTS + 1,
                ),
              warnings,
            );
          }),
        )
      : [];
    const uniqueFleetAnnexes = new Map<string, ErpDocument>();
    for (const annex of fleetAnnexResults.flatMap((rows) => rows ?? [])) {
      const name = readString(annex, this.schema.annex.fields.name);
      if (name) uniqueFleetAnnexes.set(name, annex);
    }
    const fleetAnnexRows = [...uniqueFleetAnnexes.values()].slice(
      0,
      MAX_CONTRACTS + 1,
    );
    const fleetAnnexRecords = fleetAnnexRows.slice(0, MAX_CONTRACTS);
    if (fleetAnnexRows.length > MAX_CONTRACTS)
      warnings.push("contracts_truncated");
    const fleetAnnexViewsByVehicle = new Map<
      string,
      Record<string, unknown>[]
    >();
    const fleetVehicleCodesByPlate = new Map(
      fleetRecords
        .map(
          (vehicle) =>
            [
              readString(vehicle, this.schema.vehicle.fields.plate),
              readString(vehicle, this.schema.vehicle.fields.name),
            ] as const,
        )
        .filter(
          (entry): entry is readonly [string, string] =>
            entry[0] !== null && entry[1] !== null,
        ),
    );
    const getFleetVehicleCode = (annex: ErpDocument): string | null => {
      const vehicleCode = readString(
        annex,
        this.schema.annex.fields.vehicleCode,
      );
      if (fleetVehicleNames.includes(vehicleCode ?? "")) return vehicleCode;
      const plate = readString(annex, this.schema.annex.fields.vehiclePlate);
      return plate ? (fleetVehicleCodesByPlate.get(plate) ?? null) : null;
    };
    for (const annex of fleetAnnexRecords) {
      const vehicleCode = getFleetVehicleCode(annex);
      if (!vehicleCode) continue;
      const list = fleetAnnexViewsByVehicle.get(vehicleCode) ?? [];
      list.push(this.annexView(annex));
      fleetAnnexViewsByVehicle.set(vehicleCode, list);
    }
    const fleetContractRecords = await this.resolveContracts(
      fleetAnnexRecords,
      warnings,
    );
    const fleetContractsByName = new Map(
      fleetContractRecords.map((contract) => [
        readString(contract, this.schema.contract.fields.name) ?? "",
        this.contractView(contract),
      ]),
    );
    const fleetContractNamesByVehicle = new Map<string, Set<string>>();
    for (const annex of fleetAnnexRecords) {
      const vehicleCode = getFleetVehicleCode(annex);
      const contractName = readString(annex, this.schema.annex.fields.parent);
      if (!vehicleCode || !contractName) continue;
      const names = fleetContractNamesByVehicle.get(vehicleCode) ?? new Set();
      names.add(contractName);
      fleetContractNamesByVehicle.set(vehicleCode, names);
    }
    const vehicleViews = fleetRecords.map((vehicle) => {
      const vehicleCode = readString(vehicle, this.schema.vehicle.fields.name);
      const contractNames = fleetContractNamesByVehicle.get(vehicleCode ?? "");
      return {
        ...this.vehicleView(vehicle),
        contracts: [...(contractNames ?? [])]
          .map((name) => fleetContractsByName.get(name))
          .filter(
            (contract): contract is Record<string, unknown> =>
              contract !== undefined,
          ),
        annexes: fleetAnnexViewsByVehicle.get(vehicleCode ?? "") ?? [],
      };
    });
    const managementRowsLimited = (managementRows ?? []).slice(
      0,
      MAX_CUSTOMER_MANAGEMENTS,
    );
    const customerManagements = await Promise.all(
      managementRowsLimited.map(async (row) => {
        const name = readString(
          row,
          this.schema.customerManagement.fields.name,
        );
        if (!name) return row;
        const detail = await this.optional(
          "customer_management_lookup_failed",
          () =>
            this.client
              .get(
                "customerManagement",
                name,
                [
                  this.schema.customerManagement.fields.name,
                  this.schema.customerManagement.fields.customerCode,
                  this.schema.customerManagement.fields.customerDocumentType,
                  this.schema.customerManagement.fields.customerDocument,
                  this.schema.customerManagement.fields.customerName,
                  this.schema.customerManagement.fields.customerUser,
                  this.schema.customerManagement.fields.endpointOrigin,
                  this.schema.customerManagement.fields.isRedsatelCustomer,
                  this.schema.customerManagement.fields.businessCode,
                  this.schema.customerManagement.fields.businessDocument,
                  this.schema.customerManagement.fields.businessName,
                  this.schema.customerManagement.fields.businessUser,
                  this.schema.customerManagement.fields.primaryContact,
                  this.schema.customerManagement.fields.primaryContactName,
                  this.schema.customerManagement.fields.primaryContactNumber,
                  this.schema.customerManagement.fields.lastModificationTime,
                  this.schema.customerManagement.fields.contracts,
                  this.schema.customerManagement.fields.services,
                  this.schema.customerManagement.fields.namingSeries,
                  this.schema.customerManagement.fields.owner,
                  this.schema.customerManagement.fields.modifiedBy,
                  this.schema.customerManagement.fields.modified,
                ],
                this.deadlineSignal,
              )
              .then((record) => [record]),
          warnings,
        );
        const detailRecord = detail?.[0];
        return detailRecord
          ? {
              name: readString(
                detailRecord,
                this.schema.customerManagement.fields.name,
              ),
              customer_code: readString(
                detailRecord,
                this.schema.customerManagement.fields.customerCode,
              ),
              customer_document_type: readString(
                detailRecord,
                this.schema.customerManagement.fields.customerDocumentType,
              ),
              customer_document: readString(
                detailRecord,
                this.schema.customerManagement.fields.customerDocument,
              ),
              customer_name: readString(
                detailRecord,
                this.schema.customerManagement.fields.customerName,
              ),
              customer_user: readString(
                detailRecord,
                this.schema.customerManagement.fields.customerUser,
              ),
              endpoint_origin: readString(
                detailRecord,
                this.schema.customerManagement.fields.endpointOrigin,
              ),
              is_redsatel_customer: readString(
                detailRecord,
                this.schema.customerManagement.fields.isRedsatelCustomer,
              ),
              business_code: readString(
                detailRecord,
                this.schema.customerManagement.fields.businessCode,
              ),
              business_document: readString(
                detailRecord,
                this.schema.customerManagement.fields.businessDocument,
              ),
              business_name: readString(
                detailRecord,
                this.schema.customerManagement.fields.businessName,
              ),
              business_user: readString(
                detailRecord,
                this.schema.customerManagement.fields.businessUser,
              ),
              primary_contact_name: readString(
                detailRecord,
                this.schema.customerManagement.fields.primaryContactName,
              ),
              primary_contact_number: readString(
                detailRecord,
                this.schema.customerManagement.fields.primaryContactNumber,
              ),
              last_modification_time: readString(
                detailRecord,
                this.schema.customerManagement.fields.lastModificationTime,
              ),
              contracts: readChildRows(detailRecord, [
                this.schema.customerManagement.fields.contracts,
              ]),
              services: readChildRows(detailRecord, [
                this.schema.customerManagement.fields.services,
              ]),
              owner: readString(
                detailRecord,
                this.schema.customerManagement.fields.owner,
              ),
              modified_by: readString(
                detailRecord,
                this.schema.customerManagement.fields.modifiedBy,
              ),
              modified: readString(
                detailRecord,
                this.schema.customerManagement.fields.modified,
              ),
            }
          : row;
      }),
    );
    const truncated = {
      ...(contactLinks.length > MAX_CONTACTS ||
      (links?.length ?? 0) > MAX_CONTACTS ||
      (directContacts?.length ?? 0) > MAX_CONTACTS ||
      uniqueContactNames.length > MAX_CONTACTS
        ? { contacts: true }
        : {}),
      ...(vehicles && vehicles.length > MAX_VEHICLES ? { vehicles: true } : {}),
      ...(fleetAnnexRows.length > MAX_CONTRACTS ? { contracts: true } : {}),
      ...((managementRows?.length ?? 0) > MAX_CUSTOMER_MANAGEMENTS
        ? { customerManagements: true }
        : {}),
    };

    const result = response(
      "found",
      {
        type: "customer",
        name: customerName,
        document_type: resolvedDocumentType,
        document: customerCode,
        business_name: readString(customer, customerSchema.fields.businessName),
        display_name: readString(customer, customerSchema.fields.displayName),
        username: readString(customer, customerSchema.fields.username),
        business_group: readString(
          customer,
          customerSchema.fields.businessGroup,
        ),
        business_name_ge: readString(
          customer,
          customerSchema.fields.businessNameGe,
        ),
        status: readString(customer, customerSchema.fields.status),
        contacts: contacts.filter(
          (contact): contact is Record<string, unknown> => contact !== null,
        ),
        vehicles: vehicleViews,
        customer_managements: customerManagements,
      },
      [],
      warnings,
    );
    if (Object.keys(truncated).length) result.truncated = truncated;
    return result;
  }

  private vehicleView(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.vehicle.fields;
    const plate = readString(record, fields.plate);
    const installedGps = readChildRows(record, fields.gpsRows)
      .slice(0, 5)
      .map((row) => {
        return {
          code: readString(row, fields.gpsCode),
          ...imeiDiagnostics(readRawString(row, fields.gpsImei)),
        };
      });
    return {
      name: readString(record, fields.name),
      plate,
      vehicle_character_count: plate?.length,
      chassis: readString(record, fields.chassis),
      brand: readString(record, fields.brand),
      model: readString(record, fields.model),
      year: readString(record, fields.year),
      origin_code: readString(record, fields.originCode),
      status: readString(record, fields.status),
      customer_code: readString(record, fields.customerCode),
      installed_gps: installedGps,
    };
  }

  private customerSummary(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.customer.fields;
    return {
      name: readString(record, fields.name),
      document: readString(record, fields.document),
      document_type: readString(record, fields.documentType),
      business_name: readString(record, fields.businessName),
      display_name: readString(record, fields.displayName),
      username: readString(record, fields.username),
      business_group: readString(record, fields.businessGroup),
      business_name_ge: readString(record, fields.businessNameGe),
    };
  }

  private customerView(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.customer.fields;
    return {
      name: readString(record, fields.name),
      customer_code: readString(record, fields.document),
      document_type: readString(record, fields.documentType),
      document: readString(record, fields.document),
      business_name: readString(record, fields.businessName),
      display_name: readString(record, fields.displayName),
      username: readString(record, fields.username),
      business_group: readString(record, fields.businessGroup),
      business_name_ge: readString(record, fields.businessNameGe),
      status: readString(record, fields.status),
    };
  }

  private contactView(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.contact.fields;
    const phones = readChildRows(record, [fields.phones])
      .slice(0, 3)
      .map((phone) => ({
        value: readString(phone, fields.phone),
      }));
    const emails = readChildRows(record, [fields.emails])
      .slice(0, 3)
      .map((email) => ({
        value: readString(email, fields.email),
      }));
    return {
      name: readString(record, fields.name),
      first_name: readString(record, fields.firstName),
      primary: fields.primary
        ? record[fields.primary] === 1 || record[fields.primary] === true
        : null,
      phones: phones.filter((item) => item.value),
      emails: emails.filter((item) => item.value),
    };
  }

  private annexView(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.annex.fields;
    return {
      name: readString(record, fields.name),
      parent: readString(record, fields.parent),
      status: readString(record, fields.status),
      brand: readString(record, fields.brand),
      model: readString(record, fields.model),
      year: readString(record, fields.year),
      service_code: readString(record, fields.serviceCode),
      service_name: readString(record, fields.serviceName),
      vehicle_plate: readString(record, fields.vehiclePlate),
      start_date: readString(record, fields.startDate),
      end_date: readString(record, fields.endDate),
    };
  }

  private async resolveContracts(
    annexRows: ErpDocument[],
    warnings: string[],
  ): Promise<ErpDocument[]> {
    const parentField = this.schema.annex.fields.parent;
    const parentNames = [
      ...new Set(
        annexRows
          .map((row) => readString(row, parentField))
          .filter((name): name is string => Boolean(name)),
      ),
    ];
    if (annexRows.some((row) => !readString(row, parentField)))
      warnings.push("contract_parent_missing");
    if (parentNames.length > MAX_CONTRACTS)
      warnings.push("contracts_truncated");

    const schema = this.schema.contract;
    const resolved = await Promise.all(
      parentNames.slice(0, MAX_CONTRACTS).map(async (name) => {
        const rows = await this.optional(
          "contract_lookup_failed",
          () =>
            this.list(
              "contract",
              schema.fields.name,
              name,
              schemaFields(schema.fields),
              2,
            ),
          warnings,
        );
        if (!rows || rows.length === 0) {
          if (rows) warnings.push("contract_not_resolved");
          return null;
        }
        if (rows.length > 1) {
          warnings.push("duplicate_contract_records");
          return null;
        }
        return rows[0];
      }),
    );
    return resolved.filter((record): record is ErpDocument => record !== null);
  }

  private contractView(record: ErpDocument): Record<string, unknown> {
    const fields = this.schema.contract.fields;
    return {
      name: readString(record, fields.name),
      status: readString(record, fields.status),
      business_name: readString(record, fields.businessName),
      start_date: readString(record, fields.startDate),
      end_date: readString(record, fields.endDate),
      owner: readString(record, fields.owner),
      modified_by: readString(record, fields.modifiedBy),
      modified: readString(record, fields.modified),
    };
  }
}
