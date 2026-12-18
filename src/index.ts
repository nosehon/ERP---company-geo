import { Hono } from "hono";
import { normalizeSearchInput, type SearchInput } from "./domain/input";
import { LookupService } from "./domain/lookup";
import type { AppEnvironment, InspectorIdentity } from "./env";
import { ErpClient, ErpClientError, type ErpRequestTrace } from "./erp/client";
import {
  type ErpSchema,
  ErpSchemaUnconfirmedError,
  getConfirmedSchema,
} from "./erp/schema";
import { AccessError, requireInspectorIdentity } from "./security/access";
import {
  createAccount,
  isAdmin,
  loginAccount,
  logoutAccount,
} from "./security/accounts";

const app = new Hono<AppEnvironment>();

function apiError(
  requestId: string,
  status: number,
  code: string,
  message: string,
  details?: { erp_requests: readonly ErpRequestTrace[] },
): Response {
  return Response.json(
    { error: { code, message }, request_id: requestId, ...details },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function fingerprint(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

app.use("*", async (context, next) => {
  const requestId = crypto.randomUUID();
  context.set("requestId", requestId);
  context.header("X-Request-ID", requestId);
  context.header("X-Content-Type-Options", "nosniff");
  context.header("Referrer-Policy", "no-referrer");
  context.header("X-Frame-Options", "DENY");
  context.header(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (context.req.path.startsWith("/api/"))
    context.header("Cache-Control", "no-store");
  await next();
});

app.get("/api/health", (context) => context.json({ status: "ok" }));

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function authBodySize(request: Request): boolean {
  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  const contentLength = Number(request.headers.get("content-length"));
  return (
    contentType === "application/json" &&
    (!Number.isFinite(contentLength) || contentLength <= 2_048)
  );
}

app.post("/api/auth/login", async (context) => {
  if (!sameOrigin(context.req.raw) || !authBodySize(context.req.raw))
    return apiError(
      context.get("requestId"),
      400,
      "invalid_input",
      "Revisa la solicitud.",
    );
  try {
    const body = (await context.req.json()) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 1 ||
      password.length > 256
    )
      return apiError(
        context.get("requestId"),
        400,
        "invalid_input",
        "Correo o contraseña inválidos.",
      );
    const result = await loginAccount(
      context.req.raw,
      context.env,
      email,
      password,
    );
    if (!result)
      return apiError(
        context.get("requestId"),
        401,
        "unauthorized",
        "Correo o contraseña inválidos.",
      );
    return new Response(
      JSON.stringify({
        email: result.identity.email,
        role: result.identity.role,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Set-Cookie": result.cookie,
        },
      },
    );
  } catch {
    return apiError(
      context.get("requestId"),
      503,
      "identity_unavailable",
      "La autenticación no está disponible temporalmente.",
    );
  }
});

app.post("/api/auth/logout", async (context) => {
  if (!sameOrigin(context.req.raw))
    return apiError(
      context.get("requestId"),
      403,
      "forbidden",
      "Origen no autorizado.",
    );
  try {
    const cookie = await logoutAccount(context.req.raw, context.env);
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": cookie,
      },
    });
  } catch {
    return apiError(
      context.get("requestId"),
      503,
      "identity_unavailable",
      "La autenticación no está disponible temporalmente.",
    );
  }
});

app.post("/api/admin/users", async (context) => {
  if (!sameOrigin(context.req.raw) || !authBodySize(context.req.raw))
    return apiError(
      context.get("requestId"),
      400,
      "invalid_input",
      "Revisa la solicitud.",
    );
  let identity: InspectorIdentity;
  try {
    identity = await requireInspectorIdentity(context.req.raw, context.env);
  } catch (error) {
    if (error instanceof AccessError)
      return apiError(
        context.get("requestId"),
        error.status,
        error.code,
        "No tienes permiso para administrar cuentas.",
      );
    return apiError(
      context.get("requestId"),
      503,
      "identity_unavailable",
      "La autenticación no está disponible temporalmente.",
    );
  }
  if (!isAdmin(identity, context.env))
    return apiError(
      context.get("requestId"),
      403,
      "forbidden",
      "Solo un administrador puede crear cuentas.",
    );
  try {
    const body = (await context.req.json()) as Record<string, unknown>;
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role =
      body.role === "admin"
        ? "admin"
        : body.role === "operator"
          ? "operator"
          : "";
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 12 ||
      password.length > 256 ||
      !role
    )
      return apiError(
        context.get("requestId"),
        400,
        "invalid_input",
        "Correo, rol o contraseña inválidos.",
      );
    await createAccount(context.env, email, password, role);
    return context.json({ email, role }, 201);
  } catch (error) {
    const message =
      error instanceof Error && error.message.includes("UNIQUE")
        ? "La cuenta ya existe."
        : "No se pudo crear la cuenta.";
    return apiError(
      context.get("requestId"),
      message === "La cuenta ya existe." ? 409 : 503,
      message === "La cuenta ya existe." ? "conflict" : "identity_unavailable",
      message,
    );
  }
});

app.use("/api/v1/*", async (context, next) => {
  const origin = context.req.header("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(context.req.url).origin) {
        return apiError(
          context.get("requestId"),
          403,
          "forbidden",
          "El origen de la solicitud no está autorizado.",
        );
      }
    } catch {
      return apiError(
        context.get("requestId"),
        403,
        "forbidden",
        "El origen de la solicitud no está autorizado.",
      );
    }
  }
  try {
    const identity = await requireInspectorIdentity(
      context.req.raw,
      context.env,
    );
    context.set("identity", identity);
    await next();
  } catch (error) {
    if (error instanceof AccessError) {
      const messages = {
        unauthorized: "Autenticación requerida.",
        forbidden: "No tienes permiso para usar el Inspector.",
        identity_unavailable:
          "La autenticación no está disponible temporalmente.",
      } as const;
      return apiError(
        context.get("requestId"),
        error.status,
        error.code,
        messages[error.code],
      );
    }
    return apiError(
      context.get("requestId"),
      503,
      "identity_unavailable",
      "La autenticación no está disponible temporalmente.",
    );
  }
});

app.post("/api/v1/lookups", async (context) => {
  let input: SearchInput;
  try {
    const contentType = context.req
      .header("content-type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase();
    const contentLength = Number(context.req.header("content-length"));
    if (
      contentType !== "application/json" ||
      (Number.isFinite(contentLength) && contentLength > 2_048)
    ) {
      return apiError(
        context.get("requestId"),
        400,
        "invalid_input",
        "Revisa el tipo y formato del dato ingresado.",
      );
    }
    const rawBody = await context.req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 2_048) {
      return apiError(
        context.get("requestId"),
        413,
        "request_too_large",
        "La solicitud supera el tamaño permitido.",
      );
    }
    input = normalizeSearchInput(JSON.parse(rawBody));
  } catch {
    return apiError(
      context.get("requestId"),
      400,
      "invalid_input",
      "Revisa el tipo y formato del dato ingresado.",
    );
  }

  let schema: ErpSchema;
  try {
    schema = getConfirmedSchema(context.env.ERP_SCHEMA_CONFIRMED);
  } catch (error) {
    if (error instanceof ErpSchemaUnconfirmedError) {
      return apiError(
        context.get("requestId"),
        503,
        "service_not_ready",
        "La conexión ERP aún no está habilitada.",
      );
    }
    return apiError(
      context.get("requestId"),
      503,
      "service_not_ready",
      "El servicio no está disponible.",
    );
  }

  const identity = context.get("identity");
  const actorId = await fingerprint(identity.subject);
  try {
    const rate = await context.env.LOOKUP_LIMITER.limit({ key: actorId });
    if (!rate.success) {
      return apiError(
        context.get("requestId"),
        429,
        "rate_limited",
        "Alcanzaste el límite temporal de consultas. Inténtalo más tarde.",
      );
    }
  } catch {
    return apiError(
      context.get("requestId"),
      503,
      "rate_limit_unavailable",
      "El servicio no está disponible temporalmente.",
    );
  }

  const startedAt = Date.now();
  let client: ErpClient | undefined;
  const debugDetails = () =>
    context.env.ENVIRONMENT === "development" && client
      ? { erp_requests: client.getRequestTraces() }
      : undefined;
  try {
    client = new ErpClient({
      baseUrl: context.env.ERP_API_URL,
      apiKey: context.env.ERP_API_KEY,
      environment: context.env.ENVIRONMENT,
      allowInsecureRemoteHttp:
        context.env.ENVIRONMENT === "development" &&
        context.env.ERP_ALLOW_INSECURE_HTTP === "true",
      schema,
    });
    const result = await new LookupService(client, schema).lookup(input);
    console.info(
      JSON.stringify({
        event: "lookup_completed",
        request_id: context.get("requestId"),
        actor_id: actorId,
        criterion: input.type,
        status: result.status,
        elapsed_ms: Date.now() - startedAt,
      }),
    );
    return context.json({
      ...result,
      ...debugDetails(),
      request_id: context.get("requestId"),
    });
  } catch (error) {
    if (error instanceof ErpClientError) {
      if (context.env.ENVIRONMENT === "development")
        console.error(
          JSON.stringify({
            event: "lookup_failed",
            request_id: context.get("requestId"),
            error: error.kind,
          }),
        );
      const authFailure = error.kind === "unauthorized";
      return apiError(
        context.get("requestId"),
        authFailure ? 502 : 503,
        authFailure ? "erp_auth_failed" : "erp_unavailable",
        authFailure
          ? "ERP no autorizó la consulta. Contacta al administrador."
          : "No se pudo completar la consulta. Inténtalo nuevamente.",
        debugDetails(),
      );
    }
    return apiError(
      context.get("requestId"),
      503,
      "lookup_unavailable",
      "No se pudo completar la consulta. Inténtalo nuevamente.",
      debugDetails(),
    );
  }
});

app.all("/api/*", (context) =>
  apiError(
    context.get("requestId"),
    404,
    "not_found",
    "La ruta solicitada no existe.",
  ),
);

app.all("*", (context) => context.env.ASSETS.fetch(context.req.raw));

app.onError((error, context) => {
  void error;
  return apiError(
    context.get("requestId"),
    500,
    "internal_error",
    "Ocurrió un error inesperado.",
  );
});

export default app;
