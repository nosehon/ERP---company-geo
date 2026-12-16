import { describe, expect, it, vi } from "vitest";
import { ErpClient, ErpClientError } from "../src/erp/client";
import { erpMalformedJson } from "./fixtures/responses";
import { confirmedTestSchema, fixtureFetcher } from "./support";

describe("read-only ERP client", () => {
  it("uses GET, a fixed DocType, encoded equality filters, and the server credential", async () => {
    const captures: { url: URL; init: RequestInit }[] = [];
    const fetcher = (async (input, init) => {
      captures.push({ url: new URL(String(input)), init: init ?? {} });
      return Response.json({
        data: [{ name: "GPS-SYN", imei: "x&y", private: "omit" }],
      });
    }) as typeof fetch;
    const client = new ErpClient({
      baseUrl: "https://erp.example.test/frappe",
      apiKey: "server-side-test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      fetcher,
    });

    const records = await client.list(
      "gps",
      { field: "imei", value: "x&y" },
      ["name", "imei"],
      2,
    );

    expect(captures[0]?.init.method).toBe("GET");
    expect(new Headers(captures[0]?.init.headers).get("authorization")).toBe(
      "token server-side-test-key",
    );
    expect(captures[0]?.url.pathname).toBe("/frappe/api/resource/GPS%20V2");
    expect(
      JSON.parse(captures[0]?.url.searchParams.get("filters") ?? "[]"),
    ).toEqual([["imei", "=", "x&y"]]);
    expect(captures[0]?.url.searchParams.has("parent")).toBe(false);
    expect(records).toEqual([{ name: "GPS-SYN", imei: "x&y" }]);
  });

  it("rejects fields outside the schema allowlist before making a request", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "server-side-test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      fetcher,
    });

    await expect(
      client.list("gps", { field: "imei", value: "x" }, ["password"], 1),
    ).rejects.toMatchObject({
      kind: "not_configured",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("supports bounded OR filters without accepting an unallowlisted field", async () => {
    const capture: URL[] = [];
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "server-side-test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      fetcher: (async (input) => {
        capture.push(new URL(String(input)));
        return Response.json({ data: [] });
      }) as typeof fetch,
    });

    await client.list(
      "annex",
      [
        { field: "vehicle_code", value: "VEH-SYN-001" },
        { field: "vehicle_code", value: "VEH-SYN-002" },
      ],
      ["name", "vehicle_code"],
      6,
      undefined,
      "or",
    );

    expect(
      JSON.parse(capture[0]?.searchParams.get("or_filters") ?? "[]"),
    ).toEqual([
      ["vehicle_code", "=", "VEH-SYN-001"],
      ["vehicle_code", "=", "VEH-SYN-002"],
    ]);
    expect(capture[0]?.searchParams.has("filters")).toBe(false);
  });

  it("reads a single document with sanitized child rows", async () => {
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "server-side-test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      fetcher: (async (input) => {
        expect(String(input)).toContain("/Vehiculo%20V2/VEH-SYN-001");
        return Response.json({
          data: {
            name: "VEH-SYN-001",
            tb_gps: [{ gps_code: "GPS-SYN-002", private_field: "omit" }],
          },
        });
      }) as typeof fetch,
    });

    await expect(
      client.get("vehicle", "VEH-SYN-001", ["name", "tb_gps"]),
    ).resolves.toEqual({
      name: "VEH-SYN-001",
      tb_gps: [{ gps_code: "GPS-SYN-002" }],
    });
  });

  it("rejects insecure remote origins, invalid JSON, and oversized responses", async () => {
    expect(
      () =>
        new ErpClient({
          baseUrl: "http://erp.example.test",
          apiKey: "test-key",
          environment: "production",
          schema: confirmedTestSchema(),
        }),
    ).toThrow(ErpClientError);
    expect(
      () =>
        new ErpClient({
          baseUrl: "https://erp.example.test",
          apiKey: undefined,
          environment: "production",
          schema: confirmedTestSchema(),
        }),
    ).toThrow(ErpClientError);

    const invalidJson = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      fetcher: (async () => new Response(erpMalformedJson)) as typeof fetch,
    });
    await expect(
      invalidJson.list(
        "gps",
        { field: "imei", value: "x" },
        ["name", "imei"],
        1,
      ),
    ).rejects.toMatchObject({ kind: "invalid_response" });

    const oversized = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      maxResponseBytes: 8,
      fetcher: (async () =>
        Response.json({ data: [{ name: "too-large" }] })) as typeof fetch,
    });
    await expect(
      oversized.list("gps", { field: "imei", value: "x" }, ["name", "imei"], 1),
    ).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("bounds ERP requests with an abortable timeout", async () => {
    const timeoutClient = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "test-key",
      environment: "production",
      schema: confirmedTestSchema(),
      timeoutMs: 5,
      fetcher: (async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("synthetic timeout")),
            { once: true },
          );
        })) as typeof fetch,
    });
    await expect(
      timeoutClient.list(
        "gps",
        { field: "imei", value: "x" },
        ["name", "imei"],
        1,
      ),
    ).rejects.toMatchObject({ kind: "unavailable" });
  });
});
