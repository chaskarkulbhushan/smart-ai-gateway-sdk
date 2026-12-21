# Spec Delta

## Purpose

Defines configurable answer-generation policy that chooses direct retrieval or evidence-grounded provider generation without changing existing retrieval, provider, or execution-mode contracts.

## ADDED Requirements

### Requirement: Answer strategy configuration is additive and validated

The SDK MUST accept an optional public `answerStrategy` value on `SmartAIGatewayOptions`. The supported values MUST be `retrieval-first` and `generate-first`. Omitted or explicitly `undefined` strategy MUST default to `retrieval-first`. Invalid strings, null, objects, or non-string values MUST fail predictably during gateway construction before retrieval or provider initialization.

#### Scenario: Default to retrieval-first
- **GIVEN** `answerStrategy` is omitted or explicitly `undefined`
- **WHEN** a gateway is constructed
- **THEN** the strategy is `retrieval-first` and existing retrieval-first behavior is preserved

#### Scenario: Accept both supported strategies
- **GIVEN** `answerStrategy` is `retrieval-first` or `generate-first`
- **WHEN** a gateway is constructed
- **THEN** construction succeeds and the configured strategy is retained

#### Scenario: Reject invalid strategies
- **GIVEN** `answerStrategy` is another string, null, or a non-string value
- **WHEN** gateway construction occurs
- **THEN** construction throws a predictable `TypeError` or `RangeError` before source initialization or provider use

### Requirement: Retrieval-first behavior remains backward compatible

Under `retrieval-first`, a best local result at or above `threshold` MUST be returned directly. The provider MUST not be initialized or invoked for that answer. Below-threshold, no local answer, or missing evidence behavior MUST preserve existing escalation outcomes, reasons, generation metadata, and metrics.

#### Scenario: Return a high-confidence local answer
- **GIVEN** retrieval-first mode and the best local result is greater than or equal to `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns the existing direct local answer and does not use providers

#### Scenario: Honor threshold equality
- **GIVEN** retrieval-first mode and the best result confidence equals `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns that result as a local answer

#### Scenario: Preserve below-threshold escalation
- **GIVEN** retrieval-first mode and the best local result is below `threshold`
- **WHEN** `ask()` is called
- **THEN** existing provider eligibility and escalation behavior remain unchanged

### Requirement: Generate-first uses qualifying filtered evidence

Under `generate-first`, generation MUST be permitted only by the existing execution mode and only eligible providers with a non-empty filtered `RetrievalContext`. The gateway MUST apply existing top-K and `minConfidence` filtering and MUST NOT re-embed, re-rank, or create an empty provider prompt.

#### Scenario: Generate from strong local evidence
- **GIVEN** generate-first mode, qualifying evidence exists, and a provider is eligible
- **WHEN** `ask()` is called
- **THEN** the gateway attempts provider generation instead of immediately returning a threshold-qualified local answer

#### Scenario: Enforce context relevance filtering
- **GIVEN** generate-first mode and all retrieved matches are below `minConfidence`
- **WHEN** provider eligibility is evaluated
- **THEN** no provider is invoked and the gateway follows the no-evidence fallback policy

#### Scenario: Preserve evidence provenance
- **GIVEN** qualifying evidence is generated into a provider request
- **WHEN** provider generation succeeds or fails
- **THEN** evidence references and retained source/document/chunk provenance remain consistent

### Requirement: Answer and context confidence thresholds remain independent

The existing `threshold` controls direct local-answer acceptance only under retrieval-first. It MUST NOT suppress generate-first generation while qualifying context exists. Existing `retrievalContext.minConfidence` controls evidence eligibility and MUST still apply. Existing cosine-to-confidence semantics MUST remain unchanged. Generated answers MUST NOT invent or expose a calibrated provider confidence score.

#### Scenario: Generate despite threshold-qualified local routing
- **GIVEN** generate-first mode, `threshold` is met, and filtered context qualifies
- **WHEN** provider generation is attempted
- **THEN** the local threshold does not bypass provider generation

#### Scenario: Use strongest evidence confidence for AskResult
- **GIVEN** provider generation succeeds
- **WHEN** existing AskResult confidence is populated
- **THEN** it remains the strongest retained evidence confidence, not a calibrated probability of generated-answer correctness

#### Scenario: Apply inclusive context threshold
- **GIVEN** retained evidence confidence exactly equals `retrievalContext.minConfidence`
- **WHEN** generation eligibility is checked
- **THEN** the evidence qualifies

### Requirement: Strategy and execution mode combinations are deterministic

The SDK MUST implement the following matrix:

| Execution mode | Retrieval-first | Generate-first |
|---|---|---|
| retrieval-only | Existing retrieval-only behavior | Accepted; retrieval-only takes precedence, no provider invocation |
| local-ai | Existing local-first behavior | Generate using local eligible providers only |
| hybrid | Existing hybrid behavior | Generate using local-before-remote provider policy |

#### Scenario: retrieval-only plus retrieval-first
- **GIVEN** retrieval-only and retrieval-first are configured
- **WHEN** `ask()` is called
- **THEN** existing retrieval-only behavior applies

#### Scenario: retrieval-only plus generate-first
- **GIVEN** retrieval-only and generate-first are configured
- **WHEN** `ask()` is called
- **THEN** no provider is invoked and retrieval-only local or escalation behavior takes precedence

#### Scenario: local-ai plus retrieval-first
- **GIVEN** local-ai and retrieval-first are configured
- **WHEN** a local result meets `threshold`
- **THEN** it is returned locally; otherwise existing local-provider escalation applies

#### Scenario: local-ai plus generate-first
- **GIVEN** local-ai and generate-first are configured
- **WHEN** qualifying evidence and local providers exist
- **THEN** only local eligible providers are used

#### Scenario: hybrid plus retrieval-first
- **GIVEN** hybrid and retrieval-first are configured
- **WHEN** the best local result is below `threshold`
- **THEN** existing hybrid provider fallback applies

#### Scenario: hybrid plus generate-first
- **GIVEN** hybrid and generate-first are configured
- **WHEN** qualifying evidence exists
- **THEN** existing local-before-remote provider fallback applies

### Requirement: Generate-first returns direct local answers with no qualifying evidence

When generate-first finds no source evidence, no filtered evidence, or zero matches, it MUST not invoke a provider or send an empty prompt. If the existing Router result confidence is greater than or equal to `threshold`, the gateway MUST return the existing direct local `AskResult` without generation metadata.

#### Scenario: No qualifying evidence and threshold-qualified local result
- **GIVEN** generate-first mode and no qualifying RetrievalContext evidence
- **AND** the best Router result confidence is greater than or equal to `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns the existing local answer, preserves the local source and matchedSource fields, and does not attempt generation

#### Scenario: No qualifying evidence and threshold equality
- **GIVEN** generate-first mode and no qualifying RetrievalContext evidence
- **AND** the best Router result confidence exactly equals `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns the existing direct local answer and omits generation metadata

### Requirement: Generate-first escalates when no qualifying evidence is below threshold

When generate-first finds no qualifying evidence and the best Router result is below `threshold`, the gateway MUST return the existing standardized llm escalation, keep the answer empty, record `generation.attempted=false`, and record `generation.outcome="not_attempted"`. It MUST not return the weak local answer.

#### Scenario: No qualifying evidence and below-threshold local routing
- **GIVEN** generate-first mode and no qualifying RetrievalContext evidence
- **AND** the best Router result confidence is below `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns source llm with an empty answer and generation not_attempted

#### Scenario: No evidence and no source result
- **GIVEN** generate-first mode, no source result, and no qualifying context
- **WHEN** `ask()` is called
- **THEN** the gateway returns source llm with confidence zero and generation not_attempted

#### Scenario: All searches fail
- **GIVEN** every participating source search fails
- **WHEN** generate-first context collection completes
- **THEN** no provider is invoked and existing escalation behavior is preserved with value-free failure diagnostics

#### Scenario: One source search fails
- **GIVEN** one participating source rejects search while another source returns qualifying evidence
- **WHEN** generate-first context collection completes
- **THEN** successful evidence is eligible for existing provider fallback and the search failure remains a source diagnostic, not a provider failure

#### Scenario: Source initialization fails
- **GIVEN** source initialization rejects
- **WHEN** generate-first `ask()` begins
- **THEN** gateway initialization rejects before retrieval or provider generation and no provider-failure metadata is invented

#### Scenario: Provider initialization fails
- **GIVEN** qualifying evidence exists and provider initialization rejects before generation
- **WHEN** eligible provider fallback is evaluated
- **THEN** provider initialization failure remains provider observability and existing provider fallback/attempt metadata governs the outcome

### Requirement: Generation failure uses standardized escalation

When qualifying evidence exists but no eligible provider succeeds, generate-first MUST return the existing standardized escalation result with an empty answer, existing llm source classification, and provider or timeout details in existing generation metadata. The gateway MUST not silently return the best retrieved chunk or mix direct retrieval fallback into provider failure behavior.

#### Scenario: Provider unavailable or no eligible provider
- **GIVEN** qualifying evidence exists but no eligible provider is configured or available
- **WHEN** generation is considered
- **THEN** generation is `not_attempted` and no provider attempt metadata is created

#### Scenario: Eligible provider initialization or generation fails
- **GIVEN** an eligible provider exists and its initialization or generation fails
- **WHEN** provider fallback is evaluated
- **THEN** the provider failure is recorded in existing generation attempt metadata and fallback providers may be attempted

#### Scenario: Provider timeout
- **GIVEN** an eligible provider exceeds the configured timeout
- **WHEN** fallback is evaluated
- **THEN** the attempt is recorded as `timeout`, fallback providers remain eligible, and no retrieved answer is substituted after failure

#### Scenario: Invalid provider response
- **GIVEN** a provider returns an empty answer or mismatched provider identity/type
- **WHEN** generation is evaluated
- **THEN** the attempt is recorded as `invalid_response`, fallback providers may be attempted, and final failure remains standardized escalation

#### Scenario: All eligible providers fail
- **GIVEN** qualifying evidence exists and every eligible provider fails or times out
- **WHEN** provider fallback completes
- **THEN** the result is llm escalation with generation `outcome="failure"` and existing attempt metadata

#### Scenario: Provider cancellation
- **GIVEN** provider generation is cancelled or aborted
- **WHEN** the cancellation is observed
- **THEN** existing timeout or provider-error observability remains intact and it does not become a local-answer fallback

### Requirement: Generated answers preserve provider metadata

Successful generated answers MUST remain in the existing `AskResult` shape with source `llm`, provider identity, provider type, optional model, evidence references, and existing attempt metadata. Any strategy metadata MUST be additive and optional.

#### Scenario: Return a generated answer
- **GIVEN** provider generation succeeds
- **WHEN** `AskResult` is created
- **THEN** answer, llm source, strongest evidence confidence, reason, provider identity/type/model, and evidence references are retained

### Requirement: Direct local results remain compatible

Direct local answers MUST remain source `local` and MUST not gain generated metadata.

#### Scenario: Preserve direct local result shape
- **GIVEN** retrieval-first or no-evidence generate-first fallback returns a direct local answer
- **WHEN** `AskResult` is created
- **THEN** existing local fields are retained and generation metadata is absent

### Requirement: Escalation results distinguish generation outcomes

Escalation without generation MUST remain source `llm` with `generation.attempted=false` and `not_attempted`. Escalation after generation failure MUST remain source `llm` with `generation.attempted=true` and `outcome="failure"`.

#### Scenario: Preserve escalation shapes
- **GIVEN** no generation is attempted or all generation attempts fail
- **WHEN** `AskResult` is created
- **THEN** source remains llm, answer remains empty, and generation metadata distinguishes not_attempted from failure

### Requirement: Metrics and observability remain one-count-per-request

The SDK MUST count one gateway request for one `ask()` call. Direct local answers MUST preserve existing local-hit accounting and avoided-call cost. Generated success and provider failure MUST remain llm escalations. Generation not attempted MUST not be provider failure and MUST preserve existing llm escalation accounting only for an escalated result.

#### Scenario: Count generate-first success as escalation
- **GIVEN** generate-first produces a successful provider answer
- **WHEN** metrics are read
- **THEN** totalQueries and llmFallbacks increase once and no local-answer avoided-call count is added

#### Scenario: Count generate-first failure as escalation
- **GIVEN** all eligible providers fail
- **WHEN** metrics are read
- **THEN** totalQueries and llmFallbacks increase once and generation failure does not create an additional request count

#### Scenario: Preserve no-evidence metrics
- **GIVEN** generate-first finds no qualifying evidence
- **WHEN** the request is escalated or falls back locally
- **THEN** metrics follow the resulting local-versus-escalation outcome and no provider-failure metric is added

### Requirement: Execution and privacy boundaries remain unchanged

Retrieval-only MUST never invoke providers. local-ai MUST never invoke remote providers. hybrid MUST permit only explicitly configured remote providers after existing local provider attempts. Filtered-out evidence MUST not reach any provider. Concurrent `ask()` calls MUST not share answer-strategy decisions or mutable provider request state.

#### Scenario: Isolation across concurrent calls
- **GIVEN** multiple `ask()` calls run concurrently
- **WHEN** strategies, contexts, providers, or AbortControllers are used
- **THEN** each call uses its own context and execution state without cross-request mutation

#### Scenario: Preserve local-only generation
- **GIVEN** local-ai is configured with both local and remote providers
- **WHEN** generate-first generation starts
- **THEN** only local providers are eligible

#### Scenario: Preserve remote opt-in
- **GIVEN** hybrid generate-first is configured
- **WHEN** provider selection occurs
- **THEN** configured remote providers remain eligible only after existing local provider policy and only in hybrid mode
