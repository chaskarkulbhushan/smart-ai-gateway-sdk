# Spec Delta

## MODIFIED Requirements

### Requirement: LLM escalation decision
When no source returns a result at or above the configured threshold, the SDK MUST return a standardized escalation result and MUST NOT call an external LLM provider in the default retrieval-only mode. In local-ai or hybrid mode, the gateway MAY generate an answer only from non-empty retrieval context and an eligible configured provider; when generation is unavailable or fails, it MUST return the standardized escalation result. A generated answer MUST NOT be presented as a local source answer.

#### Scenario: No source returns a result
- **WHEN** all sources return no result in retrieval-only mode
- **THEN** the gateway returns an escalation result with source `llm`, confidence 0, and a reason indicating that no local answer was found, without calling a model

#### Scenario: Best result is below threshold
- **GIVEN** the best source result is below the configured threshold
- **WHEN** the gateway answers the question in retrieval-only mode
- **THEN** it returns an escalation result and does not present the below-threshold answer as a local answer or invoke a model

#### Scenario: A source fails during search
- **GIVEN** one source fails while other sources remain available
- **WHEN** the gateway answers the question
- **THEN** it continues with the available results and does not fail the request because of that source

#### Scenario: A local result meets threshold
- **GIVEN** the best local result meets or exceeds the configured threshold
- **WHEN** the gateway answers the question in any execution mode
- **THEN** it returns that local answer without invoking a provider

#### Scenario: Generate from available retrieval context
- **GIVEN** no local result meets the configured threshold and retrieval context contains evidence
- **WHEN** the gateway answers in local-ai or hybrid mode with an eligible provider
- **THEN** it returns the generated answer as an LLM answer and retains the strongest supporting retrieval confidence and evidence provenance

#### Scenario: No retrieval context is available
- **GIVEN** no local result meets the configured threshold and retrieval context contains no evidence
- **WHEN** the gateway answers in local-ai or hybrid mode
- **THEN** it returns an escalation result without attempting generation

#### Scenario: Generation is unavailable or fails
- **GIVEN** no local result meets the configured threshold and every eligible provider is unavailable, times out, rejects the request, or cannot be configured
- **WHEN** the gateway answers in local-ai or hybrid mode
- **THEN** it returns a standardized escalation result with generation failure metadata and does not expose a failed or empty generated answer as successful

## ADDED Requirements

### Requirement: Gateway execution modes
The gateway MUST support retrieval-only, local-ai, and hybrid execution modes, default to retrieval-only, and preserve existing answer behavior when no execution mode is configured.

#### Scenario: Omit execution mode
- **GIVEN** an application constructs the gateway without an execution mode
- **WHEN** it calls the existing answer API
- **THEN** the gateway behaves as retrieval-only and never invokes a provider

#### Scenario: Use local-ai mode
- **GIVEN** the gateway is configured for local-ai mode
- **WHEN** generation is eligible
- **THEN** only configured providers classified as local may be invoked

#### Scenario: Use hybrid mode
- **GIVEN** the gateway is configured for hybrid mode with eligible local and remote providers
- **WHEN** generation is eligible
- **THEN** it attempts configured local providers before explicitly configured remote providers and may fall back to a remote provider only after local generation fails

#### Scenario: No eligible provider is configured
- **GIVEN** local-ai or hybrid mode is selected but no eligible provider is configured
- **WHEN** generation would otherwise be eligible
- **THEN** the gateway returns its standardized escalation result without sending a request

### Requirement: Explicit consent for remote generation
The gateway MUST send query or retrieval content to a remote provider only when that provider is explicitly configured and hybrid mode is selected.

#### Scenario: Remote provider is not configured
- **GIVEN** hybrid mode is selected without an explicitly configured remote provider
- **WHEN** generation is attempted
- **THEN** no query or retrieval content is sent to any remote service

#### Scenario: Remote provider is explicitly configured
- **GIVEN** hybrid mode and a remote provider are explicitly configured
- **WHEN** local providers are unavailable or fail and remote fallback is eligible
- **THEN** the gateway may send the query and packaged retrieval evidence only to that configured remote provider

### Requirement: Generation failure fallback
The gateway MUST treat provider availability, timeout, request rejection, and provider configuration failures as generation failures and MUST fall back to the next eligible provider or standardized escalation without failing the retrieval request.

#### Scenario: Local provider fails in local-ai mode
- **GIVEN** a local provider is unavailable, times out, rejects the request, or fails validation
- **WHEN** the gateway attempts generation in local-ai mode
- **THEN** it tries the next configured eligible local provider or returns escalation without attempting a remote provider

#### Scenario: Local provider fails in hybrid mode
- **GIVEN** a local provider fails and an explicitly configured remote provider is eligible
- **WHEN** the gateway attempts generation in hybrid mode
- **THEN** it may try the remote provider and records which provider ultimately succeeded or why generation failed

### Requirement: Generation observability
The SDK MUST record per-request execution mode, whether generation was attempted, provider identity when selected, and generation success or failure without requiring a dashboard.

#### Scenario: Record successful generation
- **GIVEN** a provider successfully generates an answer
- **WHEN** the gateway completes the request
- **THEN** internal request metadata records the execution mode, selected provider, generation attempt, and success

#### Scenario: Record failed generation
- **GIVEN** generation is attempted but no eligible provider succeeds
- **WHEN** the gateway returns escalation
- **THEN** internal request metadata records the execution mode, attempted providers, and failure outcome