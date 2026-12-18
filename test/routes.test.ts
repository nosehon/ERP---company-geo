import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bindings } from "../src/env";
import app from "../src/index";
import {
  erpMalformedJson,
  erpServerError,
  erpUnauthorized,
} from "./fixtures/responses";
import { fixtureFetcher, lookupTestEnv } from "./support";

const requestBody = (value: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value),
});

afterEach(() => vi.unstubAllGlobals());

describe("lookup API routes", () => {
  it("rejects missing Access identity before any ERP request", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    vi.stubGlobal("fetch", fetcher);
    const env = lookupTestEnv({
      ENVIRONMENT: "production",
      LOCAL_DEV_AUTH: "false",
      INSPECTOR_ALLOWED_EMAILS: "support@example.test",
    }) as unknown as Bindings;

    const response = await app.request(
      "https://inspector.example.test/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      env,
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      error: { code: "unauthorized" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects malformed input and unconfirmed schema without calling ERPNext", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    vi.stubGlobal("fetch", fetcher);
    const env = lookupTestEnv() as unknown as Bindings;

    const invalid = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "bad" }),
      env,
    );
    const unconfirmed = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      { ...env, ERP_SCHEMA_CONFIRMED: "false" },
    );

    expect(invalid.status).toBe(400);
    expect(unconfirmed.status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not simulate local identity for a non-loopback host", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    vi.stubGlobal("fetch", fetcher);
    const response = await app.request(
      "https://public.example.test/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      lookupTestEnv() as unknown as Bindings,
    );

    expect(response.status).toBe(401);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects cross-origin lookup requests before authenticating or calling ERP", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    vi.stubGlobal("fetch", fetcher);
    const response = await app.request(
      "http://localhost/api/v1/lookups",
      {
        ...requestBody({ type: "imei", value: "000000000000002" }),
        headers: {
          "Content-Type": "application/json",
          Origin: "https://attacker.example.test",
        },
      },
      lookupTestEnv() as unknown as Bindings,
    );

    expect(response.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("applies the per-identity rate limit before the ERP request", async () => {
    const fetcher = vi.fn(fixtureFetcher());
    const limiter = vi.fn(async () => ({ success: false }));
    vi.stubGlobal("fetch", fetcher);
    const env = lookupTestEnv({
      LOOKUP_LIMITER: { limit: limiter },
    }) as unknown as Bindings;

    const response = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      env,
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "rate_limited" },
    });
    expect(limiter).toHaveBeenCalledOnce();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns a normalized no-store result and logs no search identifier", async () => {
    vi.stubGlobal("fetch", fixtureFetcher());
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const env = lookupTestEnv() as unknown as Bindings;

    const response = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      env,
    );
    const result = (await response.json()) as {
      resource: { type: string };
      erp_requests: {
        method: string;
        status: number;
        body?: Record<string, unknown> | Record<string, unknown>[];
      }[];
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(result).toMatchObject({
      status: "assigned",
      from_cache: false,
      resource: { imei: "000000000000002" },
      conflicts: [{ type: "vehicle_assignment", active: true }],
    });
    expect(result.erp_requests.length).toBeGreaterThan(0);
    expect(result.erp_requests[0]).toMatchObject({
      method: "GET",
      status: 200,
    });
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0]?.[0]).not.toContain("000000000000002");
  });

  it.each([
    {
      label: "plate",
      input: { type: "plate", value: "TEST-001" },
      resourceType: "vehicle",
    },
    {
      label: "DNI/RUC document",
      input: { type: "document", documentType: "RUC", value: "00000000000" },
      resourceType: "customer",
    },
    {
      label: "DNI",
      input: { type: "document", documentType: "DNI", value: "00000000" },
      resourceType: "customer",
    },
  ])(
    "routes the $label criterion to its normalized resource",
    async ({ input, resourceType }) => {
      vi.stubGlobal("fetch", fixtureFetcher());
      const response = await app.request(
        "http://localhost/api/v1/lookups",
        requestBody(input),
        lookupTestEnv() as unknown as Bindings,
      );
      const result = (await response.json()) as {
        resource: { type: string };
      };

      expect(response.status).toBe(200);
      expect(result.resource.type).toBe(resourceType);
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );

  it("returns generic upstream errors without exposing ERP response bodies", async () => {
    vi.stubGlobal(
      "fetch",
      (async () =>
        new Response(erpUnauthorized.body, {
          status: erpUnauthorized.status,
        })) as typeof fetch,
    );
    const env = lookupTestEnv() as unknown as Bindings;
    const response = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      env,
    );
    const body = await response.text();

    expect(response.status).toBe(502);
    expect(body).toContain("erp_auth_failed");
    expect(body).not.toContain("Synthetic authentication failure");
    expect(body).not.toContain("test-only-fake-key");
  });

  it.each([
    {
      label: "ERP 404",
      upstreamStatus: 404,
      expectedStatus: 503,
      expectedCode: "erp_unavailable",
    },
    {
      label: "ERP 429",
      upstreamStatus: 429,
      expectedStatus: 503,
      expectedCode: "erp_unavailable",
    },
    {
      label: "ERP 500",
      upstreamStatus: 500,
      expectedStatus: 503,
      expectedCode: "erp_unavailable",
    },
    {
      label: "malformed ERP JSON",
      upstreamStatus: 200,
      expectedStatus: 503,
      expectedCode: "erp_unavailable",
      malformed: true,
    },
  ])(
    "normalizes $label without exposing upstream content",
    async (scenario) => {
      vi.stubGlobal(
        "fetch",
        (async () =>
          new Response(
            scenario.malformed
              ? erpMalformedJson
              : scenario.upstreamStatus === 500
                ? erpServerError.body
                : "synthetic upstream detail",
            { status: scenario.upstreamStatus },
          )) as typeof fetch,
      );
      const response = await app.request(
        "http://localhost/api/v1/lookups",
        requestBody({ type: "imei", value: "000000000000002" }),
        lookupTestEnv() as unknown as Bindings,
      );
      const body = await response.text();

      expect(response.status).toBe(scenario.expectedStatus);
      expect(body).toContain(scenario.expectedCode);
      expect(body).not.toContain("SyntheticERPError");
      expect(body).not.toContain("synthetic upstream detail");
    },
  );

  it("normalizes a network timeout as retryable service unavailability", async () => {
    vi.stubGlobal("fetch", (async () => {
      throw new Error("synthetic socket timeout");
    }) as typeof fetch);
    const response = await app.request(
      "http://localhost/api/v1/lookups",
      requestBody({ type: "imei", value: "000000000000002" }),
      lookupTestEnv() as unknown as Bindings,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("synthetic socket timeout");
  });

  it("serves a non-sensitive health response", async () => {
    const response = await app.request(
      "http://localhost/api/health",
      undefined,
      lookupTestEnv() as unknown as Bindings,
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });
});
