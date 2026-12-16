# Spec Delta

## Purpose

Restringe las consultas operativas a usuarios autorizados y evita que credenciales de ERPNext o datos de acceso queden expuestos al navegador.

## ADDED Requirements

### Requirement: Authenticate and authorize Inspector requests
The Inspector SHALL require an authenticated identity with permission to use the lookup service before returning ERP data.

#### Scenario: Authorized user searches
- **WHEN** an authenticated user with Inspector access submits a search
- **THEN** the Inspector processes the request and associates it with that user's identity for operational logging

#### Scenario: Missing or unauthorized identity
- **WHEN** a request has no valid identity or the identity lacks Inspector access
- **THEN** the Inspector rejects it without querying ERPNext or returning ERP data

### Requirement: Keep ERP credentials server-side
The Inspector SHALL store the ERPNext API credential as a server-side secret and SHALL never include it in browser assets, browser responses, or client-visible errors.

#### Scenario: Browser performs a lookup
- **WHEN** a browser submits a search request
- **THEN** only the Worker uses the ERP credential to call ERPNext and the browser receives normalized lookup data without the credential

#### Scenario: ERPNext returns an authentication error
- **WHEN** ERPNext rejects the server credential
- **THEN** the Inspector returns a generic integration error and does not expose the credential or raw authorization response

### Requirement: Restrict lookup volume
The Inspector SHALL enforce a per-user or per-client request limit and SHALL reject requests that exceed the configured limit.

#### Scenario: Request limit exceeded
- **WHEN** a user exceeds the configured lookup limit
- **THEN** the Inspector rejects further lookup requests for the applicable limit window and identifies the response as rate limited

### Requirement: Permit read-only ERP access
The Inspector SHALL use ERPNext credentials and API operations that can read only the resources and fields required by the approved lookup capabilities.

#### Scenario: Lookup request is processed
- **WHEN** the Inspector retrieves data from ERPNext
- **THEN** it performs a read operation using an allowed resource and field set and does not create, update, or delete ERP records
