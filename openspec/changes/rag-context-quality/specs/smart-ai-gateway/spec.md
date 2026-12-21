# Spec Delta

## MODIFIED Requirements

### Requirement: Multi-source retrieval context

The SDK MUST continue to expose readonly ranked context through `SmartAIGateway.retrieveContext(query, limit)`, with optional gateway relevance filtering. Existing calls MUST retain their behavior when the new configuration is omitted.

#### Scenario: Retrieve ranked evidence from multiple sources
- **GIVEN** multiple context-capable sources are registered with the gateway
- **WHEN** an application requests retrieval context with a positive limit
- **THEN** the gateway returns up to that many ranked matches with source provenance and diagnostics

#### Scenario: Preserve the existing answer API
- **GIVEN** an application uses both retrieval context and answer routing
- **WHEN** it calls `SmartAIGateway.ask()`
- **THEN** the gateway returns its existing single-result `AskResult` without retrieval-context fields

#### Scenario: Retrieve filtered context through the gateway
- **GIVEN** the gateway has optional `retrievalContext.minConfidence` configuration
- **WHEN** an application calls `retrieveContext(query, limit)`
- **THEN** the returned context contains only matches meeting the configured inclusive threshold

#### Scenario: Preserve existing retrieve-context behavior
- **GIVEN** no `retrievalContext` configuration is provided
- **WHEN** an application calls `retrieveContext(query, limit)`
- **THEN** the gateway preserves existing ranking, limits, provenance, diagnostics, and source behavior

#### Scenario: Preserve existing ask behavior
- **GIVEN** a gateway is configured with context relevance filtering
- **WHEN** an application calls `ask()`
- **THEN** local answer routing and retrieval-only escalation remain based on the existing `threshold`, while provider evidence uses only filtered context
