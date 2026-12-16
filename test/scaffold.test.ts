import { describe, expect, it } from "vitest";
import app from "../src/index";

describe("Worker scaffold", () => {
  it("returns a readiness response", async () => {
    const response = await app.request(
      "http://localhost/api/health",
      undefined,
      {
        ASSETS: {
          fetch: async () => new Response("Not found", { status: 404 }),
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });
});
