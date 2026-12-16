# Spec Delta

## Purpose

Ofrece a técnicos y soporte una pantalla rápida y usable en móvil para iniciar búsquedas y entender la disponibilidad o el conflicto de un recurso consultado.

## ADDED Requirements

### Requirement: Select a lookup criterion and submit a search
The interface SHALL let the user choose IMEI, plate, or DNI/RUC, enter one value, and submit the search from a phone or desktop browser.

#### Scenario: User starts a lookup
- **WHEN** the user opens the Inspector
- **THEN** the interface presents the supported criteria, a labeled input, and a clear search action

#### Scenario: User submits a search
- **WHEN** the user submits a non-empty value
- **THEN** the interface immediately shows that the lookup is in progress and prevents accidental duplicate submission until it completes

### Requirement: Present status with text and visual indicators
The interface SHALL show a textual state and a matching visual indicator for available, assigned, incomplete, not-found, and temporarily unavailable results.

#### Scenario: Resource is available
- **WHEN** the lookup confirms that the resource is available
- **THEN** the interface shows a green indicator and an explicit available or ready label

#### Scenario: Resource is assigned or blocked
- **WHEN** the lookup confirms an active assignment or blocking conflict
- **THEN** the interface shows a red indicator, an explicit assigned or blocked label, and an action to inspect conflict details

#### Scenario: Status is incomplete or unavailable
- **WHEN** the result is incomplete, not found, or the lookup failed
- **THEN** the interface uses a distinct non-green state and explains whether data is missing, incomplete, or temporarily unavailable

### Requirement: Explain conflicts and result freshness
The interface SHALL show the resource relationship causing a conflict and the consultation time when those values are returned by the Inspector.

#### Scenario: User opens conflict details
- **WHEN** the user selects the conflict detail action
- **THEN** the interface shows the related vehicle, customer, contract, last editor, and modification time that are available in the result

#### Scenario: Result is shown
- **WHEN** a lookup completes
- **THEN** the interface shows when it was consulted and indicates whether the displayed result came from cache

### Requirement: Make lookup states accessible
The interface SHALL expose form labels, keyboard focus, and result-state announcements so color is never the sole way to understand a result.

#### Scenario: User navigates without a pointer
- **WHEN** the user operates the Inspector with a keyboard or assistive technology
- **THEN** search controls and conflict details are reachable and the completed result state is announced with text

#### Scenario: User views a result on a small screen
- **WHEN** the Inspector is displayed in a mobile viewport
- **THEN** the search and result details remain readable and operable without horizontal page scrolling
