import { describe, expect, it } from "vitest";
import { LookupService } from "../src/domain/lookup";
import { ErpClient } from "../src/erp/client";
import {
  erpServerError,
  gpsAssigned,
  gpsAvailable,
  gpsUnknownStatus,
  vehicleAssigned,
  vehicleWithoutGps,
} from "./fixtures/responses";
import { confirmedTestSchema, fixtureFetcher } from "./support";

function service(fetcher = fixtureFetcher()) {
  const schema = confirmedTestSchema();
  const client = new ErpClient({
    baseUrl: "https://erp.example.test",
    apiKey: "test-only-fake-key",
    environment: "production",
    schema,
    fetcher,
  });
  return new LookupService(client, schema);
}

describe("normalized ERP lookups", () => {
  it("distinguishes available, assigned, and inactive GPS fixtures", async () => {
    const lookup = service();
    const available = await lookup.lookup({
      type: "imei",
      value: "000000000000001",
    });
    const assigned = await lookup.lookup({
      type: "imei",
      value: "000000000000002",
    });
    const inactive = await lookup.lookup({
      type: "imei",
      value: "000000000000003",
    });

    expect(available.status).toBe("available");
    expect(available.from_cache).toBe(false);
    expect(available.conflicts).toEqual([]);
    expect(available.resource).toMatchObject({
      imei_digit_count: 15,
      imei_format_valid: true,
      imei_check: "Formato de IMEI válido",
      imei_recommendation:
        "IMEI válido (15 dígitos). El GPS está libre y no requiere corrección.",
    });
    expect(assigned.status).toBe("assigned");
    expect(available.resource?.audit).toMatchObject({
      modified_by: "fixture-editor",
    });
    expect(assigned.conflicts[0]).toMatchObject({
      type: "vehicle_assignment",
      vehicle_code: "VEH-SYN-001",
      audit: { modified_by: "fixture-editor" },
    });
    expect(inactive.status).toBe("inactive");
  });

  it("looks up GPS by ERP code and returns the same vehicle assignment details", async () => {
    const result = await service().lookup({
      type: "gps_code",
      value: "GPS-SYN-002",
    });

    expect(result.status).toBe("assigned");
    expect(result.resource).toMatchObject({
      type: "gps",
      name: "GPS-SYN-002",
      imei: "000000000000002",
      vehicle: { plate: "TEST-001" },
    });
  });

  it.each([
    {
      raw: " 862092063981272",
      normalized: "862092063981272",
      digits: 15,
      valid: true,
      issues: "Espacios al inicio o al final",
      check: "Coincide con ERP (ignorando espacios)",
      recommendation:
        "En ERPNext, abre Vehiculo V2 VEH-SYN-001 y corrige la fila de tb_gps: quita los espacios de gps_imei y guarda 862092063981272. Luego vuelve a consultar.",
    },
    {
      raw: "8620920639812",
      normalized: "8620920639812",
      digits: 13,
      valid: false,
      issues: "Menos de 14 dígitos",
      check: "Código GPS encontrado; IMEI ausente o inválido",
      recommendation:
        "Verifica el IMEI en la etiqueta del equipo y corrige gps_imei en tb_gps de Vehiculo V2 VEH-SYN-001. No completes ni inventes dígitos; guarda el valor confirmado y vuelve a consultar.",
    },
  ])(
    "analyzes vehicle IMEI '$raw' against ERP",
    async ({
      raw,
      normalized,
      digits,
      valid,
      issues,
      check,
      recommendation,
    }) => {
      const fetcher = (async (input) => {
        const url = new URL(String(input));
        const path = url.pathname.split("/").filter(Boolean);
        const resource = decodeURIComponent(path.at(-1) ?? "");
        if (resource === "Vehiculo V2" && path.length === 3) {
          return Response.json({
            data: [
              {
                name: "VEH-SYN-001",
                plate: "TEST-001",
              },
            ],
          });
        }
        if (
          path.length === 4 &&
          decodeURIComponent(path.at(-2) ?? "") === "Vehiculo V2"
        ) {
          return Response.json({
            data: {
              ...vehicleAssigned.data[0],
              tb_gps: [
                {
                  gps_code: "GPS-SYN-002",
                  gps_imei: raw,
                },
              ],
            },
          });
        }
        if (resource === "GPS V2") {
          return Response.json({
            data: [
              {
                name: "GPS-SYN-002",
                imei: "862092063981272",
              },
            ],
          });
        }
        return fixtureFetcher()(input);
      }) as typeof fetch;
      const result = await service(fetcher).lookup({
        type: "plate",
        value: "TEST-001",
      });

      expect(result.resource?.installed_gps).toEqual([
        {
          code: "GPS-SYN-002",
          imei: valid ? normalized : raw,
          stored_imei: raw,
          normalized_imei: normalized,
          imei_digit_count: digits,
          imei_format_valid: valid,
          imei_issues: issues,
          imei_check: check,
          imei_recommendation: recommendation,
        },
      ]);
    },
  );

  it("does not show a historical vehicle link for a GPS ERP marks as free", async () => {
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "GPS V2"
      ) {
        return Response.json({
          data: [
            {
              ...gpsAvailable.data[0],
              vehicle_code: "VEH-SYN-001",
              assigned: 0,
            },
          ],
        });
      }
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "Version"
      ) {
        expect(url.searchParams.get("limit_page_length")).toBe("20");
        return Response.json({
          data: [
            {
              docname: "GPS-SYN-001",
              owner: "tecnico@example.test",
              creation: "2026-11-23 10:21:29.801776",
              data: JSON.stringify({
                added: [],
                changed: [
                  ["assigned", 1, 0],
                  ["vehicle_code", "VEH-SYN-001", null],
                ],
                removed: [],
                row_changed: [],
              }),
            },
          ],
        });
      }
      return fixtureFetcher()(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "imei",
      value: "000000000000001",
    });

    expect(result.status).toBe("available");
    expect(result.conflicts).toEqual([]);
    expect(result.resource).toMatchObject({
      assigned: false,
      vehicle: null,
      previous_vehicle: {
        name: "VEH-SYN-001",
        plate: "TEST-001",
        installed_gps: [],
      },
      previous_vehicle_code: "VEH-SYN-001",
      previous_assignment: {
        changed_at: "2026-11-23 10:21:29.801776",
        changed_by: "tecnico@example.test",
        vehicle_code: "VEH-SYN-001",
      },
      customer: null,
      contracts: [],
      annexes: [],
    });
  });

  it("keeps the confirmed free status and reports unavailable GPS history", async () => {
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "Version"
      ) {
        return new Response("unavailable", { status: 500 });
      }
      return fixtureFetcher()(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "imei",
      value: "000000000000001",
    });

    expect(result.status).toBe("available");
    expect(result.warnings).toContain("gps_history_lookup_failed");
    expect(result.resource).toMatchObject({
      assigned: false,
      previous_assignment: null,
    });
  });

  it("normalizes plate results and returns bounded customer contacts and fleet", async () => {
    const lookup = service();
    const vehicle = await lookup.lookup({ type: "plate", value: "TEST-001" });
    const customer = await lookup.lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(vehicle.resource).toMatchObject({
      plate: "TEST-001",
      vehicle_character_count: 8,
      chassis: "CHASSIS-SYN-001",
      origin_code: "CONTRACT-SYN-001",
      installed_gps: [{ code: "GPS-SYN-002", imei: "000000000000002" }],
      customer: {
        customer_code: "00000000000",
        username: "usuario@example.invalid",
        business_group: "GROUP-SYN-001",
      },
    });
    expect(customer.status).toBe("found");
    expect(customer.resource).toMatchObject({
      document: "00000000000",
      customer_managements: [
        {
          name: "GCLI-SYN-001",
          customer_code: "CUSTOMER-SYN-001",
          customer_document: "00000000000",
          contracts: [
            {
              contract_code: "CONTRACT-SYN-001",
              vehicle_plate: "TEST-001",
              vehicle_status: "Habilitado",
            },
          ],
          services: [{ service: "MONITORING-DASHBOARD", synchronized: 1 }],
        },
      ],
      contacts: [
        { first_name: "Contacto sintético", phones: [{ value: "000000000" }] },
        {
          name: "CONTACT-SYN-002",
          first_name: null,
          primary: false,
          phones: [],
          emails: [],
        },
      ],
      vehicles: [
        {
          plate: "TEST-001",
          vehicle_character_count: 8,
          customer_code: "CUSTOMER-SYN-001",
          origin_code: "CONTRACT-SYN-001",
          installed_gps: [
            {
              imei: "000000000000002",
              imei_digit_count: 15,
              imei_format_valid: true,
            },
          ],
          contracts: [{ name: "CONTRACT-SYN-001" }],
          annexes: [
            {
              name: "ANNEX-SYN-VEH-001",
              parent: "CONTRACT-SYN-001",
              vehicle_plate: "TEST-001",
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(customer)).not.toContain("private_field");
  });

  it("finds contacts by customer code without requesting child tables in the list query", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      const fields: unknown = JSON.parse(
        url.searchParams.get("fields") ?? "[]",
      );
      if (
        url.pathname.endsWith("/Contact") &&
        Array.isArray(fields) &&
        fields.some(
          (field: unknown) =>
            typeof field === "string" &&
            ["tb_number", "tb_email"].includes(field),
        )
      ) {
        return Response.json(
          { exception: "Child table fields cannot be listed" },
          { status: 400 },
        );
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(result.status).toBe("found");
    expect(result.warnings).not.toContain("contacts_lookup_failed");
    expect(result.resource?.contacts).toContainEqual(
      expect.objectContaining({
        name: "CONTACT-SYN-002",
        first_name: null,
        primary: false,
        phones: [],
        emails: [],
      }),
    );
  });

  it("returns all six customer contacts instead of truncating the sixth", async () => {
    const fallback = fixtureFetcher();
    const contacts = Array.from({ length: 6 }, (_, index) => {
      const number = index + 1;
      return {
        name: `CONTACT-SYN-${String(number).padStart(3, "0")}`,
        customer_code: "CUSTOMER-SYN-001",
        first_name: `Contacto ${number}`,
      };
    });
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      const pathParts = url.pathname.split("/").filter(Boolean);
      if (
        decodeURIComponent(pathParts.at(-2) ?? "") === "Contact" &&
        pathParts.length >= 4
      ) {
        const name = decodeURIComponent(pathParts.at(-1) ?? "");
        const contact = contacts.find((item) => item.name === name);
        return Response.json({
          data: contact
            ? {
                ...contact,
                is_primary_contact: 0,
                tb_number: [],
                tb_email: [],
              }
            : {},
        });
      }
      if (decodeURIComponent(pathParts.at(-1) ?? "") === "Contact") {
        const filters: unknown = JSON.parse(
          url.searchParams.get("filters") ?? "[]",
        );
        if (
          Array.isArray(filters) &&
          filters.some(
            (filter) =>
              Array.isArray(filter) &&
              filter[0] === "customer_code" &&
              filter[2] === "CUSTOMER-SYN-001",
          )
        ) {
          const limit = Number(
            url.searchParams.get("limit_page_length") ?? contacts.length,
          );
          return Response.json({ data: contacts.slice(0, limit) });
        }
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(result.truncated?.contacts).toBeUndefined();
    const returnedContacts = result.resource?.contacts;
    expect(returnedContacts).toHaveLength(6);
    expect(
      Array.isArray(returnedContacts)
        ? returnedContacts.map((contact) => contact.name)
        : [],
    ).toEqual(contacts.map((contact) => contact.name));
  });

  it("searches a DNI without dropping leading zeros", async () => {
    const result = await service().lookup({
      type: "document",
      documentType: "DNI",
      value: "00000000",
    });

    expect(result.status).toBe("found");
    expect(result.resource).toMatchObject({
      document_type: "DNI",
      document: "00000000",
      business_name: "Cliente DNI de prueba",
    });
  });

  it("includes bounded contracts and annexes in the customer's fleet", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "GPS V2"
      ) {
        return Response.json({
          data: [{ ...gpsAssigned.data[0], assigned: "Pending review" }],
        });
      }
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Anexo Contrato"
      ) {
        return Response.json({
          data: [
            {
              name: "ANNEX-SYN-FLEET-001",
              parent: "CONTRACT-SYN-001",
              vehicle_code: "VEH-SYN-001",
              vehicle_status: "Active",
              service_code: "SERVICE-SYN-001",
            },
          ],
        });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(result.resource?.vehicles).toMatchObject([
      {
        plate: "TEST-001",
        contracts: [{ name: "CONTRACT-SYN-001", status: "Active" }],
        annexes: [{ name: "ANNEX-SYN-FLEET-001" }],
      },
    ]);
  });

  it("reports when the fleet contract and annex limit truncates results", async () => {
    const fallback = fixtureFetcher();
    const annexes = Array.from({ length: 6 }, (_, index) => ({
      name: `ANNEX-SYN-${String(index).padStart(3, "0")}`,
      parent: "CONTRACT-SYN-001",
      vehicle_code: "VEH-SYN-001",
      vehicle_status: "Active",
    }));
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Anexo Contrato"
      ) {
        return Response.json({ data: annexes });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(result.truncated).toEqual({ contracts: true });
    expect(result.warnings).toContain("contracts_truncated");
    const vehicles = result.resource?.vehicles as
      | Record<string, unknown>[]
      | undefined;
    expect(vehicles?.[0]?.annexes).toHaveLength(5);
  });

  it("keeps unknown status values unknown and reports failed secondary lookups as partial", async () => {
    const unknownFetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "GPS V2"
      ) {
        return Response.json(gpsUnknownStatus);
      }
      return fixtureFetcher()(input, init);
    }) as typeof fetch;
    const unknown = await service(unknownFetcher).lookup({
      type: "imei",
      value: "000000000000009",
    });
    expect(unknown.status).toBe("unknown");

    const partialFetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/Vehiculo%20V2/")) {
        return new Response(erpServerError.body, {
          status: erpServerError.status,
        });
      }
      return fixtureFetcher()(input, init);
    }) as typeof fetch;
    const partial = await service(partialFetcher).lookup({
      type: "imei",
      value: "000000000000002",
    });
    expect(partial.status).toBe("partial");
    expect(partial.warnings).toContain("vehicle_lookup_failed");
    expect(JSON.stringify(partial)).not.toContain("SyntheticERPError");
  });

  it("does not treat a vehicle link as an active assignment without confirmed state", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") === "GPS V2"
      ) {
        return Response.json({
          data: [{ ...gpsAssigned.data[0], assigned: "Pending review" }],
        });
      }
      if (url.pathname.includes("/Vehiculo%20V2/")) {
        return Response.json({
          data: { ...vehicleAssigned.data[0], status: "Pending review" },
        });
      }
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Anexo Contrato"
      ) {
        return Response.json({ data: [] });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "imei",
      value: "000000000000002",
    });

    expect(result.status).toBe("unknown");
    expect(result.conflicts[0]).toMatchObject({
      type: "vehicle_assignment",
      active: false,
    });
    expect(result.warnings).toContain("vehicle_assignment_state_unconfirmed");
  });

  it("confirms an assignment through an active contract annex", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      const resource = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
      if (resource === "GPS V2") {
        return Response.json({
          data: [{ ...gpsAssigned.data[0], assigned: "Pending review" }],
        });
      }
      if (
        resource === "Vehiculo V2" ||
        url.pathname.includes("/Vehiculo%20V2/")
      ) {
        return Response.json({
          data: { ...vehicleAssigned.data[0], status: "Pending review" },
        });
      }
      if (resource === "Anexo Contrato") {
        return Response.json({
          data: [
            {
              name: "ANNEX-SYN-001",
              parent: "CONTRACT-SYN-001",
              vehicle_code: "VEH-SYN-001",
              vehicle_status: "Active",
            },
          ],
        });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "imei",
      value: "000000000000002",
    });

    expect(result.status).toBe("assigned");
    expect(result.conflicts[0]).toMatchObject({ active: true });
    expect(result.resource?.contracts).toMatchObject([
      {
        name: "CONTRACT-SYN-001",
        status: "Active",
        modified_by: "fixture-editor",
      },
    ]);
  });

  it("does not confirm an active annex when its parent contract is inactive", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      const resource = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
      if (resource === "GPS V2") {
        return Response.json({
          data: [{ ...gpsAssigned.data[0], assigned: "Pending review" }],
        });
      }
      if (
        resource === "Vehiculo V2" ||
        url.pathname.includes("/Vehiculo%20V2/")
      ) {
        return Response.json({
          data: { ...vehicleAssigned.data[0], status: "Pending review" },
        });
      }
      if (resource === "Anexo Contrato") {
        return Response.json({
          data: [
            {
              name: "ANNEX-SYN-001",
              parent: "CONTRACT-SYN-001",
              vehicle_code: "VEH-SYN-001",
              vehicle_status: "Active",
            },
          ],
        });
      }
      if (resource === "ContratoV2") {
        return Response.json({
          data: [
            {
              name: "CONTRACT-SYN-001",
              contract_status: "Cancelled",
            },
          ],
        });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "imei",
      value: "000000000000002",
    });

    expect(result.status).toBe("unknown");
    expect(result.conflicts[0]).toMatchObject({ active: false });
  });

  it("returns not found only after a successful empty ERP response", async () => {
    const notFound = await service().lookup({
      type: "plate",
      value: "MISSING-01",
    });
    expect(notFound.status).toBe("not_found");
  });

  it("reports a vehicle with an explicitly empty installed-GPS table", async () => {
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Vehiculo V2"
      ) {
        return Response.json(vehicleWithoutGps);
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "plate",
      value: "TEST-002",
    });

    expect(result.status).toBe("unknown");
    expect(result.resource?.installed_gps).toEqual([]);
    expect(result.warnings).toContain("vehicle_has_no_installed_gps");
  });

  it("does not silently select one of multiple exact plate matches", async () => {
    const duplicate = {
      ...vehicleAssigned.data[0],
      name: "VEH-SYN-DUPLICATE",
    };
    const fetcher = (async (input) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Vehiculo V2"
      ) {
        return Response.json({ data: [vehicleAssigned.data[0], duplicate] });
      }
      return Response.json({ data: [] });
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "plate",
      value: "TEST-001",
    });

    expect(result.status).toBe("partial");
    expect(result.warnings).toContain("duplicate_primary_records");
  });

  it("caps fleet results and reports truncation", async () => {
    const vehicles = Array.from({ length: 11 }, (_, index) => ({
      ...vehicleAssigned.data[0],
      name: `VEH-SYN-${String(index).padStart(3, "0")}`,
      plate: `TEST-${String(index).padStart(3, "0")}`,
    }));
    const fallback = fixtureFetcher();
    const fetcher = (async (input, init) => {
      const url = new URL(String(input));
      if (
        decodeURIComponent(url.pathname.split("/").at(-1) ?? "") ===
        "Vehiculo V2"
      ) {
        const limit = Number(url.searchParams.get("limit_page_length") ?? "20");
        return Response.json({ data: vehicles.slice(0, limit) });
      }
      return fallback(input, init);
    }) as typeof fetch;
    const result = await service(fetcher).lookup({
      type: "document",
      documentType: "RUC",
      value: "00000000000",
    });

    expect(result.resource?.vehicles).toHaveLength(10);
    expect(result.truncated).toEqual({ vehicles: true });
  });
});
