import type { Bindings, InspectorIdentity } from "../env";

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const PASSWORD_ITERATIONS = 120_000;
const SESSION_COOKIE = "qi_session";

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  role: "admin" | "operator";
  active: number;
}

interface SessionRow {
  user_id: string;
  email: string;
  role: "admin" | "operator";
  active: number;
  expires_at: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return bytesToBase64(new Uint8Array(hash));
}

async function derivePassword(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: PASSWORD_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

function cookieValue(request: Request): string | null {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=") || null;
  }
  return null;
}

function cookieHeader(value: string, maxAge: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

function accountIdentity(row: SessionRow): InspectorIdentity {
  return {
    subject: `account:${row.user_id}`,
    email: row.email,
    groups: [`account:${row.role}`],
    local: false,
    account: true,
    role: row.role,
  };
}

export function authDb(env: Bindings): D1Database {
  if (!env.AUTH_DB) throw new Error("AUTH_DB is not configured");
  return env.AUTH_DB;
}

export async function accountFromSession(
  request: Request,
  env: Bindings,
): Promise<InspectorIdentity | null> {
  const token = cookieValue(request);
  if (!token || !env.AUTH_DB) return null;
  const tokenHash = await digest(token);
  const row = await env.AUTH_DB.prepare(
    `SELECT s.user_id, u.email, u.role, u.active, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`,
  )
    .bind(tokenHash, Math.floor(Date.now() / 1000))
    .first<SessionRow>();
  if (row?.active !== 1) return null;
  return accountIdentity(row);
}

export async function loginAccount(
  request: Request,
  env: Bindings,
  email: string,
  password: string,
): Promise<{ identity: InspectorIdentity; cookie: string } | null> {
  const db = authDb(env);
  const normalizedEmail = email.trim().toLowerCase();
  const row = await db
    .prepare(
      "SELECT id, email, password_hash, password_salt, role, active FROM users WHERE email = ? LIMIT 1",
    )
    .bind(normalizedEmail)
    .first<AccountRow>();
  if (row?.active !== 1) return null;
  const passwordHash = await derivePassword(
    password,
    base64ToBytes(row.password_salt),
  );
  if (passwordHash !== row.password_hash) return null;

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = bytesToBase64(tokenBytes);
  const tokenHash = await digest(token);
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    )
    .bind(tokenHash, row.id, now, now + SESSION_TTL_SECONDS)
    .run();
  const secure = new URL(request.url).protocol === "https:";
  return {
    identity: {
      subject: `account:${row.id}`,
      email: row.email,
      groups: [`account:${row.role}`],
      local: false,
      account: true,
      role: row.role,
    },
    cookie: cookieHeader(token, SESSION_TTL_SECONDS, secure),
  };
}

export async function logoutAccount(
  request: Request,
  env: Bindings,
): Promise<string> {
  const token = cookieValue(request);
  if (token && env.AUTH_DB)
    await env.AUTH_DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await digest(token))
      .run();
  const secure = new URL(request.url).protocol === "https:";
  return cookieHeader("", 0, secure);
}

export async function createAccount(
  env: Bindings,
  email: string,
  password: string,
  role: "admin" | "operator",
): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const passwordHash = await derivePassword(password, salt);
  const id = crypto.randomUUID();
  await authDb(env)
    .prepare(
      "INSERT INTO users (id, email, password_hash, password_salt, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
    )
    .bind(
      id,
      email.trim().toLowerCase(),
      passwordHash,
      bytesToBase64(salt),
      role,
      Math.floor(Date.now() / 1000),
    )
    .run();
}

export function isAdmin(identity: InspectorIdentity, env: Bindings): boolean {
  if (identity.account) return identity.role === "admin";
  const groups = (env.INSPECTOR_ADMIN_GROUPS ?? "")
    .split(",")
    .map((group) => group.trim())
    .filter(Boolean);
  return groups.some((group) => identity.groups.includes(group));
}
