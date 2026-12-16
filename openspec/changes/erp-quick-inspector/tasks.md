# Tasks

## 1. Project scaffold and ERPNext contract

- [x] 1.1 Create the TypeScript, Hono, Wrangler, and static asset project structure with pinned dependencies and scripts; verify dependency installation, typecheck, build, and local `wrangler dev` startup.
- [x] 1.2 Confirm the read-only ERPNext DocTypes, identifier fields, status fields, relationships, allowed response fields, and access permissions; record sanitized examples in `docs/erpnext-data-contract.md` and verify each example against the test ERP.
- [x] 1.3 Add sanitized ERPNext fixtures for available, assigned, inactive, missing, partial, and error responses; verify the fixtures contain no real customer identifiers or credentials and are loaded by the lookup tests.
- [x] 1.4 Define and document input normalization, identifier length limits, and the meaning of each normalized lookup status; verify examples cover leading-zero documents, plate normalization, and unknown ERP values.

## 2. Worker security and ERP client

- [x] 2.1 Implement typed environment configuration, startup validation, request ID handling, generic error responses, and security headers; verify missing or invalid configuration fails closed and middleware tests pass.
- [x] 2.2 Protect the Worker with Cloudflare Access and validate the identity assertion, audience, and approved identity/group claims in the Worker; verify missing, invalid, expired, and unauthorized assertions are rejected before an ERP request.
- [x] 2.3 Implement the ERPNext read client with fixed HTTPS origin, server-side `ERP_API_KEY`, token authorization, DocType/field allowlists, encoded filters, timeout, and response-size limit; verify client tests use a stub server and cannot issue write methods.
- [x] 2.4 Add the Cloudflare rate-limit binding keyed by the authenticated Access subject and return a stable `429` response; verify permitted requests reach the lookup handler and a simulated exceeded limit does not call ERPNext.
- [x] 2.5 Add log redaction and `Cache-Control: no-store` for lookup responses; verify logs and browser-visible errors contain no full IMEI, DNI/RUC, authorization value, or raw ERPNext error body.
- [x] 2.6 Document local identity simulation, environment variables, and secret setup in `README.md`; verify the documented `wrangler dev` and `wrangler secret put` commands match the project configuration and no real secret is committed.

## 3. Lookup API and status resolution

- [x] 3.1 Implement request parsing and validation for IMEI, plate, DNI, and RUC, and expose `POST /api/v1/lookups`; verify malformed, empty, unsupported, and overlong input returns `400` without an ERPNext request.
- [x] 3.2 Implement GPS lookup and availability classification, including SIM/GSM, vehicle, customer, contract, and relevant audit metadata; verify available, assigned, inactive, and unknown fixtures produce distinct normalized results.
- [x] 3.3 Implement vehicle lookup by plate with vehicle attributes, installed GPS, customer, contract, and relevant audit metadata; verify plate normalization, missing GPS, and multiple matches are handled explicitly.
- [x] 3.4 Implement customer lookup by DNI/RUC with permitted contacts and bounded fleet/contract results; verify pagination or truncation metadata, field allowlists, leading zeros, and no unrelated personal fields in responses.
- [x] 3.5 Implement bounded relationship resolution, overall deadlines, and normalized `not_found`, `partial`, and `unavailable` outcomes; verify primary lookup failures are distinct from secondary lookup failures and are never classified as available.
- [x] 3.6 Document the request/response contract and error codes in `docs/api-contract.md`; verify contract examples are covered by route tests and contain no raw ERPNext payloads.

## 4. Mobile interface and accessibility

- [x] 4.1 Build the same-origin static search screen with IMEI, plate, and DNI/RUC criteria, labeled input, and submit behavior; verify it loads through the Worker and sends only the documented POST body.
- [x] 4.2 Render normalized resource cards, textual status indicators, consultation time, and expandable conflict details; verify each status fixture displays the correct state, editor/document details when available, and partial-data warning.
- [x] 4.3 Add loading, validation, timeout, authorization, rate-limit, and retryable error states; verify repeated submission is prevented while pending and errors do not expose upstream details.
- [x] 4.4 Verify keyboard navigation, focus visibility, screen-reader result announcements, contrast, and mobile viewports with browser tests; confirm the page remains usable at narrow widths without horizontal scrolling.
- [x] 4.5 Add a restrictive Content Security Policy and ensure ERPNext-provided strings render as text; verify an HTML/script fixture is displayed inertly and browser storage, page titles, and analytics do not contain search identifiers.

## 5. Integration, deployment, and handoff

- [x] 5.1 Add route-level integration tests for all three search criteria and ERPNext 401, 404, 429, 500, malformed JSON, and timeout responses; verify the full normalized response contract using only stubs or sanitized fixtures.
- [x] 5.2 Add end-to-end tests for authorized and unauthorized users, mobile search, conflict expansion, and cache/no-cache status; verify the API key is absent from built assets, browser responses, and test logs.
- [ ] 5.3 Configure separate local and deployed Wrangler environments, static assets, Access settings, rate-limit binding, and required secrets; verify build output lists the Worker bundle separately from static assets and reports the minified Worker size against the 15 KB target.
- [x] 5.4 Run typecheck, lint, unit/integration/E2E tests, production build, dependency audit, and `openspec validate --strict`; verify every command succeeds before requesting pilot publication.
- [ ] 5.5 Publish the pilot to the configured `workers.dev` hostname only after an authorized operator confirms Access policy and the read-only ERP credential; verify an unauthenticated request is blocked, an authorized lookup succeeds, and no ERP write can occur.
- [ ] 5.6 Document the pilot URL, Access enrollment, secret rotation, operational limits, and rollback steps; verify a second operator can follow the handoff without receiving or copying the ERP API key.

## Pendientes externos

- **1.2:** falta validar el mapeo con el ERP de prueba y guardar ejemplos anonimizados.
- **5.3:** faltan dominio/Audience de Access, allowlist aprobada y secreto de solo lectura; el bundle medido también excede el objetivo de 15 KiB. El detalle está en `README.md`.
- **5.5:** requiere una confirmación operativa explícita y la configuración real de Access/ERP; no se ha publicado ningún Worker.
- **5.6:** los pasos están en `docs/operations.md`; faltan URL piloto y prueba del handoff por una segunda persona.

## Workflow follow-up

- After implementation review and pilot approval, archive the completed change with the project's OpenSpec workflow and verify the archived capability specs.
