## ADDED Requirements

### Requirement: Multi-source retrieval context
The SDK MUST let applications request a readonly, ranked context of evidence across context-capable registered sources through `SmartAIGateway.retrieveContext(query, limit)`. It MUST expose the result types from the package entry point without changing the response shape or selection behavior of `SmartAIGateway.ask()`.

#### Scenario: Retrieve ranked evidence from multiple sources
- **GIVEN** multiple context-capable sources are registered with the gateway
- **WHEN** an application requests retrieval context with a positive limit
- **THEN** the gateway returns up to that many ranked matches with source provenance and diagnostics

#### Scenario: Preserve the existing answer API
- **GIVEN** an application uses both retrieval context and answer routing
- **WHEN** it calls `SmartAIGateway.ask()`
- **THEN** the gateway returns its existing single-result `AskResult` without retrieval-context fields
