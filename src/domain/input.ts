export type SearchInput =
  | { type: "gps"; identifier: "imei" | "gps_code"; value: string }
  | { type: "imei"; value: string }
  | { type: "gps_code"; value: string }
  | { type: "plate"; value: string }
  | { type: "client"; value: string }
  | { type: "document"; documentType: "DNI" | "RUC"; value: string };

export class InputValidationError extends Error {
  constructor() {
    super("Revisa el tipo y formato del dato ingresado.");
    this.name = "InputValidationError";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeGpsCode(value: string): string {
  const normalized = value.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(normalized))
    throw new InputValidationError();
  return normalized;
}

export function normalizeSearchInput(value: unknown): SearchInput {
  const body = asRecord(value);
  if (
    !body ||
    typeof body.type !== "string" ||
    typeof body.value !== "string"
  ) {
    throw new InputValidationError();
  }

  const raw = body.value.trim();
  if (raw.length === 0 || raw.length > 64) throw new InputValidationError();

  if (body.type === "gps") {
    const imei = raw.replace(/\s+/g, "");
    if (/^\d{14,16}$/.test(imei))
      return { type: "gps", identifier: "imei", value: imei };
    return {
      type: "gps",
      identifier: "gps_code",
      value: normalizeGpsCode(raw),
    };
  }

  if (body.type === "imei") {
    const normalized = raw.replace(/\s+/g, "");
    if (!/^\d{14,16}$/.test(normalized)) throw new InputValidationError();
    return { type: "imei", value: normalized };
  }

  if (body.type === "gps_code") {
    return { type: "gps_code", value: normalizeGpsCode(raw) };
  }

  if (body.type === "plate") {
    const normalized = raw.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9-]{1,17}$/.test(normalized)) throw new InputValidationError();
    return { type: "plate", value: normalized };
  }

  if (body.type === "client") {
    const normalized = raw.replace(/\s+/g, " ").trim();
    if (!/^[\p{L}\p{N}._@ -]{1,64}$/u.test(normalized))
      throw new InputValidationError();
    return { type: "client", value: normalized };
  }

  if (body.type === "document") {
    const documentType = body.documentType;
    if (documentType === "DNI" && /^\d{8}$/.test(raw)) {
      return { type: "document", documentType, value: raw };
    }
    if (documentType === "RUC" && /^\d{11}$/.test(raw)) {
      return { type: "document", documentType, value: raw };
    }
  }

  throw new InputValidationError();
}
