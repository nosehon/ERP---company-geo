# Design

## Context

See `proposal.md` for the motivation and user-visible scope. This workspace has no existing application code or published OpenSpec capabilities; the only starting material is the Quick Inspector plan. The referenced Remote Logistic project provides useful ERPNext examples (`GPS V2`, `Vehiculo V2`, `Customer`, `ContratoV2`, `modified_by`, and `modified`), but its implementation is not the schema contract for this new application.

The actual ERPNext DocTypes, field names, relationships, and permission behavior remain to be confirmed against a read-only test credential before implementation. The design must preserve the requirements in `specs/erp-resource-lookup/spec.md`, `specs/inspection-access/spec.md`, and `specs/quick-inspector-interface/spec.md` without treating candidate field names as confirmed facts.

## Goals / Non-Goals

**Goals:**

- Keep the Worker as a small, stateless, read-only boundary between the browser and ERPNext.
- Make every returned state explainable from the ERP response and identify incomplete or failed relationship lookups.
- Protect the `workers.dev` pilot with Cloudflare Access and keep ERP credentials and personal identifiers out of browser-visible URLs and logs.
- Make local development and deployment reproducible with Wrangler.

**Non-Goals:**

- Change ERPNext, Remote Logistic, or any other source system.
- Persist search history, customer snapshots, or user data in a new database.
- Write, assign, release, or update ERP resources.
- Promise zero latency when the result depends on a remote ERPNext request.

## Decisions

### 1. One same-origin Worker serves the API and static interface

Use TypeScript and Hono for the Worker API, and serve the lightweight HTML, CSS, and browser JavaScript from the same Worker deployment through the Cloudflare Assets binding. Keep API routes under `/api/v1/` and route other requests to the static assets.

This keeps browser requests same-origin, avoids a separate API domain and CORS policy, and allows the API and UI to be released together. A separate Pages or frontend deployment remains possible later, but adds a second deployment and origin without improving the MVP.

The bundle target is **under 15 KB for the minified Worker code**, measured and reported separately from static assets. Do not count this target as met until the build output confirms the measurement; do not remove authentication, validation, or error handling to meet it.

### 2. Cloudflare Access authenticates users before lookup routes

Protect the Worker itself with a Cloudflare Access application and an allow policy for the approved technician/support identities or groups. This works with a `workers.dev` hostname and covers every domain attached to the protected Worker. The Worker must validate the Access identity assertion and configured audience before using its subject for authorization and rate-limit keys. If the assertion is missing or invalid, lookup routes fail closed.

This reuses Cloudflare's identity gate instead of introducing a password database or custom login flow. Local development uses a test identity fixture or Wrangler's Access simulation; it must not add a production bypass header. Configure Access policies separately from `wrangler deploy` and verify the Worker is protected before publishing a usable URL. Cloudflare documents Worker-level and hostname-level Access for `workers.dev` in [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).

### 3. Lookup input is sent in a POST body

Expose one endpoint, `POST /api/v1/lookups`, with a validated body such as:

```json
{ "type": "imei", "value": "123456789012345" }
```

For DNI/RUC, include the document type explicitly. Use `GET /api/health` only for a non-sensitive readiness check. Sending lookup identifiers in a body avoids placing DNI/RUC and IMEI values in browser history, referrer URLs, and routine URL logs. The lookup endpoint remains read-only with respect to ERPNext and returns `Cache-Control: no-store`.

Validate the criterion, length, and allowed character set before any outbound request. Normalize plate case and surrounding whitespace; preserve identifier digits and leading zeros. Build ERP filters with URL/query encoders, never by concatenating raw user input into a URL.

### 4. A single ERPNext client uses a fixed origin and allowlisted resources

Implement one server-side ERP client with `ERP_API_URL` and `ERP_API_KEY` from Worker configuration and secrets. Require HTTPS outside local development. Validate the ERP origin at startup against configured deployment values; do not accept a URL, DocType, field list, or filter operator from the browser.

The client sends Frappe's token authorization header and exposes only read operations for the confirmed DocTypes. Keep a field allowlist for each search and use small result limits. Do not request `fields=["*"]` or return raw ERPNext payloads to the browser. Do not log authorization headers, full search values, or raw ERP error bodies.

Before implementation, confirm the names and links for GPS, vehicle, customer, contacts, contract, and any child-table annex. Candidate names from the reference project are hints only. Store the confirmed mapping in one adapter so schema changes do not spread across routes and UI code.

### 5. Relationship resolution is bounded and may return partial data

Each search begins with one exact lookup for its primary resource. Follow only the relationships needed for the requested result. Make independent secondary reads concurrently; make dependent reads in sequence. Set an overall deadline and per-request timeout, initially 3–5 seconds per ERP request, with at most one retry for a transient read failure if time remains.

Return `not_found` only when ERPNext successfully completed the primary lookup and confirmed there is no matching record. Return `unavailable` for authentication, network, timeout, rate-limit, or server failures. If the primary resource exists but a secondary link cannot be resolved, return `partial` with the unresolved relationship identified.

Use a normalized response envelope:

```json
{
  "status": "assigned",
  "consulted_at": "2026-10-25T12:00:00Z",
  "from_cache": false,
  "resource": {},
  "conflicts": [],
  "warnings": []
}
```

The response contains only the fields allowed for the criterion. Map expected states such as `available`, `assigned`, `inactive`, `not_found`, `partial`, and `unavailable` from documented ERP fields and verified relationships. Unknown ERP values remain `unknown`; absence of a relationship alone is not proof that a GPS is free. Include `owner`, `modified_by`, and `modified` only for the document that explains the reported conflict and only when ERPNext returns them.

### 6. No lookup cache in the initial release

Do not cache lookup responses in the browser, Worker Cache API, or a persistent store for the MVP. Availability and assignment are operationally sensitive and must reflect the newest ERP response. Every successful result carries `consulted_at` and `from_cache: false`; the interface can already represent the cache state if a measured latency problem later justifies a reviewed cache policy.

This favors freshness and avoids retaining DNI/RUC, contacts, or fleet results. It also means perceived latency depends on ERPNext. The interface renders immediately, announces loading, and provides a bounded timeout message rather than claiming a zero-second result.

### 7. Access and request limits are separate controls

Use an Access identity subject as the rate-limit key for lookups and apply a conservative starting limit configurable per environment. Cloudflare's Worker Rate Limiting binding supports user-specific keys, but counters are approximate and scoped to a Cloudflare location; use it to control routine lookup volume, not as a strict global quota. Access remains the authorization control. See [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

Health checks do not consume the lookup quota. Requests rejected by Access or the rate limiter do not call ERPNext. Return a stable `429` response for rate-limited lookups.

### 8. The browser renders only normalized data

Keep the interface framework-free unless implementation measurements show a clear need for one. Use a criterion selector, one input, and a submit action. Render results as stacked cards on mobile and allow conflict details to expand in place. Use text labels as well as colors for every state.

Insert ERPNext strings as text, not HTML. Set a restrictive Content Security Policy and standard security headers. Do not put customer identifiers in analytics, console output, persistent browser storage, or the page title. Include a request identifier and consultation timestamp in results and support logs.

## Risks / Trade-offs

- [ERPNext fields or relationships differ from candidate names] → Complete a schema discovery step with sanitized responses before coding; do not classify a resource as available until required assignment fields are confirmed.
- [Access is enabled incorrectly or another Worker route bypasses its policy] → Protect the Worker rather than only one hostname, validate the identity assertion in the Worker, and include an unauthenticated deployment check before release.
- [ERPNext latency exceeds the interface target] → Measure end-to-end and ERP latency separately; bound requests and show timeout/partial states. Consider caching only through a later decision that defines freshness and personal-data handling.
- [Approximate rate limiting allows bursts across regions] → Keep Access as the authorization boundary and choose a limit suitable for accidental or routine overuse; the feature is not a billing or strict quota system.
- [The 15 KB target conflicts with required security code] → Report Worker and static asset sizes separately and revise the target if measurement shows that meeting it would weaken required behavior.
- [Sensitive values appear in logs or upstream error details] → Use POST bodies, explicit log redaction, generic client errors, and fixtures that contain no real customer data.

## Migration Plan

There are no database migrations. Deploy as a new Worker without changing ERPNext or Remote Logistic.

1. Confirm the ERPNext read-only account, DocTypes, fields, and relationships using a test environment; create sanitized fixtures for each supported lookup and error case.
2. Configure Cloudflare Access for the Worker and an allow policy for approved users; configure the rate-limit binding and per-environment non-secret settings.
3. Store `ERP_API_KEY` with `wrangler secret put` separately for each environment. Never add it to `.env.example`, source control, browser assets, or `wrangler.toml` as plain text.
4. Run `wrangler dev` with test fixtures or a controlled test ERP account. Verify valid, missing, partial, unauthorized, rate-limited, and timeout behavior.
5. Deploy the pilot with `wrangler deploy`, verify Access protection and the read-only credential, then test from a mobile browser. Keep `workers.dev` for the pilot; Cloudflare recommends a custom domain or Worker route for production workloads, as described in [Workers routes and domains](https://developers.cloudflare.com/workers/configuration/routing/).
6. Roll back by routing traffic to the previous Worker version or disabling the Worker. If a secret may have been exposed, rotate the ERPNext key independently; no search data migration is needed.

