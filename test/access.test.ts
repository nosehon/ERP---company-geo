import { exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Bindings, InspectorIdentity } from "../src/env";
import {
  isIdentityAllowed,
  requireInspectorIdentity,
} from "../src/security/access";

const issuer = "https://team.example.cloudflareaccess.com";
const audience = "inspector-test-audience";
const identity: InspectorIdentity = {
  subject: "user-synthetic-001",
  email: "tecnico@example.test",
  groups: ["field-operations"],
  local: false,
};

let privateKey: CryptoKey;
let publicJwk: JWK;

function accessEnv(overrides: Record<string, unknown> = {}) {
  return {
    ENVIRONMENT: "production",
    ACCESS_TEAM_DOMAIN: "team.example.cloudflareaccess.com",
    ACCESS_AUD: audience,
    INSPECTOR_ALLOWED_EMAILS: "tecnico@example.test",
    INSPECTOR_ALLOWED_GROUPS: "field-operations",
    LOOKUP_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response() },
    ...overrides,
  } as unknown as Bindings;
}

async function token(
  options: {
    aud?: string;
    iss?: string;
    exp?: number;
    email?: string;
    groups?: string[];
  } = {},
) {
  const builder = new SignJWT({
    email: options.email ?? identity.email,
    groups: options.groups ?? identity.groups,
  })
    .setProtectedHeader({
      alg: "RS256",
      kid: "synthetic-access-key",
      typ: "JWT",
    })
    .setIssuer(options.iss ?? issuer)
    .setAudience(options.aud ?? audience)
    .setSubject(identity.subject)
    .setIssuedAt();
  if (options.exp) builder.setExpirationTime(options.exp);
  else builder.setExpirationTime("5m");
  return builder.sign(privateKey);
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: "synthetic-access-key",
    alg: "RS256",
    use: "sig",
  };
  vi.stubGlobal("fetch", (async (input: RequestInfo | URL) => {
    if (String(input) !== `${issuer}/cdn-cgi/access/certs`) {
      return new Response("unexpected URL", { status: 404 });
    }
    return Response.json({ keys: [publicJwk] });
  }) as typeof fetch);
});

afterAll(() => vi.unstubAllGlobals());

describe("Cloudflare Access identity validation", () => {
  it("rejects missing and malformed assertions", async () => {
    await expect(
      requireInspectorIdentity(
        new Request("https://inspector.example.test"),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    await expect(
      requireInspectorIdentity(
        new Request("https://inspector.example.test", {
          headers: { "Cf-Access-Jwt-Assertion": "not-a-jwt" },
        }),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  });

  it("checks signature, issuer, audience, and expiry", async () => {
    const valid = await token();
    const request = new Request("https://inspector.example.test", {
      headers: { "Cf-Access-Jwt-Assertion": valid },
    });
    await expect(
      requireInspectorIdentity(request, accessEnv()),
    ).resolves.toMatchObject(identity);

    const wrongAudience = await token({ aud: "another-app" });
    await expect(
      requireInspectorIdentity(
        new Request(request.url, {
          headers: { "Cf-Access-Jwt-Assertion": wrongAudience },
        }),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401 });

    const wrongIssuer = await token({
      iss: "https://other-team.cloudflareaccess.com",
    });
    await expect(
      requireInspectorIdentity(
        new Request(request.url, {
          headers: { "Cf-Access-Jwt-Assertion": wrongIssuer },
        }),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401 });

    const expired = await token({ exp: Math.floor(Date.now() / 1000) - 60 });
    await expect(
      requireInspectorIdentity(
        new Request(request.url, {
          headers: { "Cf-Access-Jwt-Assertion": expired },
        }),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401 });

    const anotherPair = await generateKeyPair("RS256");
    const wrongSignature = await new SignJWT({
      email: identity.email,
      groups: identity.groups,
    })
      .setProtectedHeader({
        alg: "RS256",
        kid: "synthetic-access-key",
        typ: "JWT",
      })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(identity.subject)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(anotherPair.privateKey);
    await expect(
      requireInspectorIdentity(
        new Request(request.url, {
          headers: { "Cf-Access-Jwt-Assertion": wrongSignature },
        }),
        accessEnv(),
      ),
    ).rejects.toMatchObject({ status: 401 });

    await expect(
      requireInspectorIdentity(
        request,
        accessEnv({ ACCESS_TEAM_DOMAIN: "team.example.test?other=host" }),
      ),
    ).rejects.toMatchObject({ status: 503, code: "identity_unavailable" });
  });

  it("authorizes exact emails and approved groups and rejects other identities", async () => {
    const valid = await token();
    const request = new Request("https://inspector.example.test", {
      headers: { "Cf-Access-Jwt-Assertion": valid },
    });
    await expect(
      requireInspectorIdentity(
        request,
        accessEnv({ INSPECTOR_ALLOWED_EMAILS: "" }),
      ),
    ).resolves.toMatchObject({ subject: identity.subject });
    await expect(
      requireInspectorIdentity(
        request,
        accessEnv({
          INSPECTOR_ALLOWED_EMAILS: "",
          INSPECTOR_ALLOWED_GROUPS: "support",
        }),
      ),
    ).rejects.toMatchObject({ status: 403, code: "forbidden" });
    await expect(
      requireInspectorIdentity(
        request,
        accessEnv({
          INSPECTOR_ALLOWED_EMAILS: "",
          INSPECTOR_ALLOWED_GROUPS: "",
        }),
      ),
    ).rejects.toMatchObject({ status: 403, code: "forbidden" });

    expect(
      isIdentityAllowed(
        { ...identity, email: "OTHER@example.test", groups: [] },
        accessEnv(),
      ),
    ).toBe(false);
    expect(
      isIdentityAllowed(
        { ...identity, email: "OTHER@example.test" },
        accessEnv({ INSPECTOR_ALLOWED_EMAILS: "" }),
      ),
    ).toBe(true);
  });
});
