import { createRemoteJWKSet, type JWTPayload, jwtVerify } from "jose";
import type { Bindings, InspectorIdentity } from "../env";
import { accountFromSession } from "./accounts";

export class AccessError extends Error {
  constructor(
    readonly status: 401 | 403 | 503,
    readonly code: "unauthorized" | "forbidden" | "identity_unavailable",
  ) {
    super(code);
    this.name = "AccessError";
  }
}

const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function accessIssuer(value: string | undefined): string | null {
  const domain = value
    ?.trim()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  if (!domain || domain.length > 253 || /[\s/?#@]/.test(domain)) return null;
  try {
    const url = new URL(`https://${domain}`);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.host.toLowerCase() !== domain.toLowerCase()
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"
  );
}

function localIdentity(
  request: Request,
  env: Bindings,
): InspectorIdentity | null {
  const hostname = new URL(request.url).hostname;
  if (
    env.ENVIRONMENT !== "development" ||
    env.LOCAL_DEV_AUTH !== "true" ||
    !isLoopbackHostname(hostname)
  ) {
    return null;
  }

  const email = env.LOCAL_DEV_EMAIL?.trim().toLowerCase();
  if (!email?.includes("@")) throw new AccessError(503, "identity_unavailable");
  return {
    subject: `local:${email}`,
    email,
    groups: ["local-development"],
    local: true,
  };
}

function claimsIdentity(payload: JWTPayload): InspectorIdentity {
  const subject = typeof payload.sub === "string" ? payload.sub : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const groups = Array.isArray(payload.groups)
    ? payload.groups.filter(
        (group): group is string => typeof group === "string",
      )
    : [];

  if (!subject || !email?.includes("@"))
    throw new AccessError(401, "unauthorized");
  return { subject, email, groups, local: false };
}

export function isIdentityAllowed(
  identity: InspectorIdentity,
  env: Bindings,
): boolean {
  if (identity.account) return true;
  if (identity.local) return true;
  const emails = list(env.INSPECTOR_ALLOWED_EMAILS).map((email) =>
    email.toLowerCase(),
  );
  const groups = list(env.INSPECTOR_ALLOWED_GROUPS);
  const adminGroups = list(env.INSPECTOR_ADMIN_GROUPS);
  return (
    emails.includes(identity.email) ||
    identity.groups.some(
      (group) => groups.includes(group) || adminGroups.includes(group),
    )
  );
}

async function verifiedIdentity(
  request: Request,
  env: Bindings,
): Promise<InspectorIdentity> {
  const account = await accountFromSession(request, env);
  if (account) return account;
  const simulated = localIdentity(request, env);
  if (simulated) return simulated;

  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) throw new AccessError(401, "unauthorized");

  const issuer = accessIssuer(env.ACCESS_TEAM_DOMAIN);
  const audience = env.ACCESS_AUD?.trim();
  if (
    !issuer ||
    !audience ||
    audience.length > 256 ||
    /\s/.test(audience) ||
    audience === "configure-before-deploy"
  ) {
    throw new AccessError(503, "identity_unavailable");
  }

  let jwks = jwksByIssuer.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    jwksByIssuer.set(issuer, jwks);
  }

  try {
    const { payload } = await jwtVerify(assertion, jwks, { issuer, audience });
    return claimsIdentity(payload);
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? String(error.code) : "";
    if (code.startsWith("ERR_JWKS_"))
      throw new AccessError(503, "identity_unavailable");
    throw new AccessError(401, "unauthorized");
  }
}

export async function requireInspectorIdentity(
  request: Request,
  env: Bindings,
): Promise<InspectorIdentity> {
  const identity = await verifiedIdentity(request, env);
  if (!isIdentityAllowed(identity, env))
    throw new AccessError(403, "forbidden");
  return identity;
}

export function accessConfigurationIsValid(env: Bindings): boolean {
  if (env.ENVIRONMENT === "development") return true;
  const audience = env.ACCESS_AUD?.trim();
  return Boolean(
    accessIssuer(env.ACCESS_TEAM_DOMAIN) &&
      audience &&
      audience.length <= 256 &&
      !/\s/.test(audience) &&
      audience !== "configure-before-deploy" &&
      (list(env.INSPECTOR_ALLOWED_EMAILS).length > 0 ||
        list(env.INSPECTOR_ALLOWED_GROUPS).length > 0 ||
        list(env.INSPECTOR_ADMIN_GROUPS).length > 0),
  );
}
