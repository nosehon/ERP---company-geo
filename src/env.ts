export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface AssetBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Bindings {
  ENVIRONMENT?: string;
  LOCAL_DEV_AUTH?: string;
  LOCAL_DEV_EMAIL?: string;
  ERP_API_URL?: string;
  ERP_API_KEY?: string;
  ERP_ALLOW_INSECURE_HTTP?: string;
  ERP_SCHEMA_CONFIRMED?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  INSPECTOR_ALLOWED_EMAILS?: string;
  INSPECTOR_ALLOWED_GROUPS?: string;
  INSPECTOR_ADMIN_GROUPS?: string;
  AUTH_DB?: D1Database;
  LOOKUP_LIMITER: RateLimitBinding;
  ASSETS: AssetBinding;
}

export interface InspectorIdentity {
  subject: string;
  email: string;
  groups: string[];
  local: boolean;
  account?: boolean;
  role?: "admin" | "operator";
}

export interface Variables {
  requestId: string;
  identity: InspectorIdentity;
}

export interface AppEnvironment {
  Bindings: Bindings;
  Variables: Variables;
}
