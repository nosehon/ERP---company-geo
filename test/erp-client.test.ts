import { describe, expect, it, vi } from "vitest";
import { ErpClient, ErpClientError } from "../src/erp/client";
import { erpMalformedJson } from "./fixtures/responses";
import { confirmedTestSchema, fixtureFetcher } from "./support";

describe("read-only ERP client", () => {
  it("collects sanitized ERP request traces only in development", async () => {
    const options = {
      baseUrl: "https://erp.example.test",
      apiKey: "server-side-test-key",
      schema: confirmedTestSchema(),
      fetcher: (async () =>
        Response.json({
          data: [{ name: "GPS-SYN", imei: "123", private: "omit" }],
        })) as typeof fetch,
    };
    const developmentClient = new ErpClient({
      ...options,
      environment: "development",
    });

    await developmentClient.list(
      "gps",
      { field: "imei", value: "123" },
      ["name", "imei"],
      1,
    );

    expect(developmentClient.getRequestTraces()).toHaveLength(1);
    expect(developmentClient.getRequestTraces()[0]).toMatchObject({
      method: "GET",
      status: 200,
      title: "GPS",
      doctype: "GPS V2",
      duration_ms: expect.any(Number),
      input: {
        filters: [["imei", "=", "123"]],
        fields: ["name", "imei"],
        limit_page_length: 1,
      },
      search: "Búsqueda por IMEI (3 dígitos) = 123",
      found: "IMEI: 123 (3 dígitos)",
      body: [{ name: "GPS-SYN", imei: "123" }],
    });
    expect(developmentClient.getRequestTraces()[0]?.url).toContain(
      "/api/resource/GPS%20V2?",
    );

    const productionClient = new ErpClient({
      ...options,
      environment: "production",
    });
    await productionClient.list(
      "gps",
      { field: "imei", value: "123" },
      ["name", "imei"],
      1,
    );
    expect(productionClient.getRequestTraces()).toEqual([]);
  });

  it("adds customer and vehicle context to every ERP trace when available", async () => {
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "server-side-test-key",
      environment: "development",
      schema: confirmedTestSchema(),
      fetcher: (async () =>
        Response.json({
          data: [
            {
              name: "VEH-SYN-001",
              plate: "TEST-001",
              customer_code: "CLI-SYN-001",
            },
          ],
        })) as typeof fetch,
    });

    await client.list(
      "vehicle",
      { field: "plate", value: "TEST-001" },
      ["name", "plate", "customer_code"],
      1,
    );

    expect(client.getRequestTraces()[0]?.found).toBe(
      "Cliente: CLI-SYN-001 · Vehículo: TEST-001 · Código: VEH-SYN-001 · Placa: TEST-001",
    );
  });

  it("keeps dispatch order, filter semantics and a safe trace for failed requests", async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "test-key",
      environment: "development",
      schema: confirmedTestSchema(),
      fetcher: fixtureFetcher(async (url) => {
        if (url.searchParams.has("or_filters")) return pending;
        if (url.pathname.endsWith("VEH-1"))
          return Response.json({ data: { name: "VEH-1", secret: "omit" } });
        if (url.pathname.endsWith("VEH-2"))
          return new Response("omit", { status: 403 });
        if (url.pathname.endsWith("VEH-3")) return new Response("omit");
        throw new Error("omit");
      }),
    });
    const list = client.list(
      "annex",
      [
        { field: "vehicle_code", value: "VEH-1" },
        { field: "vehicle_code", value: "VEH-2" },
      ],
      ["name"],
      6,
      undefined,
      "or",
    );
    await client.get("vehicle", "VEH-1", ["name"]);
    finish(Response.json({ data: [] }));
    await list;
    for (const id of [2, 3, 4])
      await expect(
        client.get("vehicle", `VEH-${id}`, ["name"]),
      ).rejects.toThrow(ErpClientError);
    const traces = client.getRequestTraces();
    expect(traces).toMatchObject([
      {
        input: {
          or_filters: [
            ["vehicle_code", "=", "VEH-1"],
            ["vehicle_code", "=", "VEH-2"],
          ],
          parent: "ContratoV2",
          limit_page_length: 6,
        },
        body: [],
      },
      {
        doctype: "Vehiculo V2",
        input: { name: "VEH-1" },
        body: { name: "VEH-1" },
      },
      { status: 403, error: "unauthorized" },
      { status: 200, error: "invalid_response" },
      { status: null, error: "unavailable" },
    ]);
    expect(JSON.stringify(traces)).not.toMatch(
      /test-key|omit|secret|Authorization/i,
    );
  });

  it("limits nested trace fields without altering the original version data", async () => {
    const data = JSON.stringify({
      changed: [
        ["assigned", 1, 0],
        ["password", "omit", null],
      ],
      added: ["omit"],
    });
    const client = new ErpClient({
      baseUrl: "https://erp.example.test",
      apiKey: "test-key",
      environment: "development",
      schema: confirmedTestSchema(),
      fetcher: fixtureFetcher((url) =>
        Response.json({
          data: url.pathname.endsWith("Version")
            ? [{ data }]
            : { tb_services: [{ service: "GPS", private: "omit" }] },
        }),
      ),
    });
    expect(
      await client.list(
        "version",
        { field: "docname", value: "GPS-1" },
        ["data"],
        20,
      ),
    ).toEqual([{ data }]);
    await client.get("customerManagement", "G-1", ["tb_services"]);
    const traces = client.getRequestTraces();
    expect(traces[0].body).toEqual([
      { data: JSON.stringify({ changed: [["assigned", 1, 0]] }) },
    ]);
    expect(traces[1].body).toEqual({ tb_services: [{ service: "GPS" }] });
    expect(JSON.stringify(traces)).not.toContain("omit");
  });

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
