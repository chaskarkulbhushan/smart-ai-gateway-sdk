# Spec Delta

## MODIFIED Requirements

### Requirement: Best-result confidence routing

Under the default `retrieval-first` strategy, the SDK MUST evaluate results from all available sources, select the highest-confidence result, and return a local answer when that confidence is greater than or equal to the configured answer acceptance `threshold`. Under `generate-first`, a threshold-qualified local result MUST not bypass provider generation when qualifying filtered evidence exists.

#### Scenario: Highest-confidence local result meets threshold
- **GIVEN** multiple sources return results and the highest confidence meets the threshold
- **WHEN** retrieval-first answers the question
- **THEN** the gateway returns the highest-confidence answer with source `local` and identifies the matched source

#### Scenario: Confidence equals threshold
- **GIVEN** the best result confidence equals the configured threshold
- **WHEN** retrieval-first answers the question
- **THEN** the gateway returns that result as a local answer

#### Scenario: Generate-first ignores direct-answer precedence
- **GIVEN** generate-first is configured and qualifying context exists
- **WHEN** the best local result meets `threshold`
- **THEN** the gateway attempts provider generation instead of returning the local answer

### Requirement: LLM escalation decision

When no source returns a result at or above the configured threshold under retrieval-first, or when generate-first has no qualifying evidence or all provider attempts fail, the SDK MUST return a standardized llm escalation result and MUST preserve provider-failure observability only for actual provider attempts.

#### Scenario: No source returns a result
- **WHEN** all sources return no result
- **THEN** the gateway returns an escalation result with source `llm`, confidence 0, and a reason indicating no local answer was found

#### Scenario: Best result is below threshold
- **GIVEN** the best source result is below the configured threshold
- **WHEN** retrieval-first answers the question
- **THEN** the gateway returns an escalation result and does not present the below-threshold answer as a local answer

#### Scenario: A source fails during search
- **GIVEN** one source fails while other sources remain available
- **WHEN** the gateway answers the question
- **THEN** it continues with the available results and does not fail the request because of that source

#### Scenario: Generate-first has no qualifying evidence and local result meets threshold
- **GIVEN** generate-first has no qualifying context and the best local result meets `threshold`
- **WHEN** generation eligibility is checked
- **THEN** the gateway returns the existing direct local answer without generation metadata

#### Scenario: Generate-first has no qualifying evidence and local result is below threshold
- **GIVEN** generate-first has no qualifying context and the best local result is below `threshold`
- **WHEN** generation eligibility is checked
- **THEN** the gateway returns standardized llm escalation with generation not_attempted and does not return the weak local answer

#### Scenario: Generate-first providers all fail
- **GIVEN** qualifying evidence exists and all eligible providers fail
- **WHEN** fallback completes
- **THEN** the gateway returns standardized llm escalation with generation outcome failure and attempt metadata

### Requirement: Multi-source retrieval context

The SDK MUST continue to expose readonly ranked context through `SmartAIGateway.retrieveContext(query, limit)` and use that same context and context relevance filtering for generate-first provider evidence. Existing calls and omitted strategy behavior MUST remain backward compatible.

#### Scenario: Retrieve ranked evidence from multiple sources
- **GIVEN** multiple context-capable sources are registered with the gateway
- **WHEN** an application requests retrieval context with a positive limit
- **THEN** the gateway returns up to that many ranked matches with source provenance and diagnostics

#### Scenario: Preserve the existing answer API
- **GIVEN** an application uses both retrieval context and answer routing
- **WHEN** it calls `SmartAIGateway.ask()`
- **THEN** the gateway returns the existing direct-local, generated, or escalation response shape

#### Scenario: Reuse context in generate-first
- **GIVEN** generate-first is configured
- **WHEN** qualifying evidence exists
- **THEN** provider requests are packaged from the existing filtered context, preserving top-K, contextRank, sourceRank, and provenance
