# Spec Delta

## Purpose

Permite a técnicos y soporte consultar en ERPNext la identidad, disponibilidad y relaciones de GPS, vehículos y clientes usando datos que ya poseen durante su trabajo.

## ADDED Requirements

### Requirement: Search resources by supported identifiers
The Inspector SHALL accept a single IMEI, vehicle plate, or DNI/RUC as the search criterion and SHALL query only the corresponding ERP resource types.

#### Scenario: Search by IMEI
- **WHEN** an authorized user submits a valid IMEI
- **THEN** the result identifies the matching GPS and reports its vehicle, SIM, customer, and contract relationships when ERPNext provides them

#### Scenario: Search by plate
- **WHEN** an authorized user submits a valid plate
- **THEN** the result identifies the matching vehicle and reports its brand, model, chassis, installed GPS, and ERP status when available

#### Scenario: Search by customer document
- **WHEN** an authorized user submits a valid DNI or RUC
- **THEN** the result identifies the customer and returns its permitted contacts and associated vehicle fleet

### Requirement: Validate and constrain lookup input
The Inspector SHALL validate the selected criterion and normalize its value before querying ERPNext, and SHALL reject malformed or overlong input without sending a request.

#### Scenario: Invalid identifier
- **WHEN** the submitted value is empty or invalid for its selected criterion
- **THEN** the Inspector returns a validation error and makes no ERPNext request

### Requirement: Report availability without conflating missing data
The Inspector SHALL classify a GPS as available only when ERPNext data confirms that it is enabled and has no active vehicle or contract assignment; a missing or incomplete relationship SHALL be reported as unknown or incomplete.

#### Scenario: GPS is confirmed available
- **WHEN** ERPNext returns an enabled GPS with no active assignment
- **THEN** the result reports it as available

#### Scenario: GPS has an active assignment
- **WHEN** ERPNext returns an active vehicle or contract relationship for the GPS
- **THEN** the result reports it as assigned and includes the conflicting resource when available

#### Scenario: GPS relationship cannot be established
- **WHEN** ERPNext omits or cannot resolve data required to determine assignment
- **THEN** the result reports an unknown or incomplete state instead of available

### Requirement: Return only permitted fields and bounded results
The Inspector SHALL return only fields needed for operational inspection and SHALL limit or paginate contact, contract, and fleet results.

#### Scenario: Customer has many related records
- **WHEN** a customer has more related contacts or vehicles than the response limit
- **THEN** the result indicates that additional records exist and exposes a bounded page of permitted fields

### Requirement: Explain lookup freshness and partial results
The Inspector SHALL include the consultation time and SHALL distinguish a complete result from one where a related lookup failed or returned incomplete data.

#### Scenario: Related lookup fails
- **WHEN** the primary resource is found but a secondary relationship cannot be retrieved
- **THEN** the Inspector returns the primary resource with a partial status and identifies which relationship could not be resolved

#### Scenario: ERPNext is unavailable
- **WHEN** ERPNext does not respond successfully before the configured timeout
- **THEN** the Inspector reports a temporary lookup failure and does not describe the resource as available or not found
