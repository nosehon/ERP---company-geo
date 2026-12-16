import { describe, expect, it } from "vitest";
import {
  InputValidationError,
  normalizeSearchInput,
} from "../src/domain/input";

describe("lookup input normalization", () => {
  it("uses one GPS search type and identifies IMEIs versus ERP codes", () => {
    expect(
      normalizeSearchInput({ type: "gps", value: " 000000000000001 " }),
    ).toEqual({
      type: "gps",
      identifier: "imei",
      value: "000000000000001",
    });
    expect(
      normalizeSearchInput({ type: "gps", value: " Gps2-00093819 " }),
    ).toEqual({
      type: "gps",
      identifier: "gps_code",
      value: "GPS2-00093819",
    });
  });

  it("normalizes IMEI and plate while preserving document leading zeros", () => {
    expect(
      normalizeSearchInput({ type: "imei", value: " 000000000000001 " }),
    ).toEqual({
      type: "imei",
      value: "000000000000001",
    });
    expect(
      normalizeSearchInput({ type: "gps_code", value: " Gps2-00093819 " }),
    ).toEqual({ type: "gps_code", value: "GPS2-00093819" });
    expect(
      normalizeSearchInput({ type: "plate", value: " ab 123 cd " }),
    ).toEqual({
      type: "plate",
      value: "AB123CD",
    });
    expect(
      normalizeSearchInput({
        type: "document",
        documentType: "RUC",
        value: "00000000000",
      }),
    ).toEqual({ type: "document", documentType: "RUC", value: "00000000000" });
    expect(
      normalizeSearchInput({ type: "client", value: " CLI-00038929 " }),
    ).toEqual({ type: "client", value: "CLI-00038929" });
  });

  it.each([
    null,
    {},
    { type: "imei", value: "" },
    { type: "imei", value: "12345" },
    { type: "gps_code", value: "GPS/00093819" },
    { type: "plate", value: "@@@" },
    { type: "document", documentType: "DNI", value: "1234567" },
    { type: "document", documentType: "RUC", value: "12345678" },
    { type: "other", value: "abc" },
    { type: "plate", value: "A".repeat(65) },
  ])("rejects invalid identifier %#", (value) => {
    expect(() => normalizeSearchInput(value)).toThrow(InputValidationError);
  });
});
