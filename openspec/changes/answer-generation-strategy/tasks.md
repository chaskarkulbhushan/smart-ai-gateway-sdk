# Tasks

## 1. Public Configuration and Validation

- [x] 1.1 Add exported `AnswerStrategy` union and optional `answerStrategy` field to `SmartAIGatewayOptions`; verify ESM/CJS declarations expose the additive API.
- [x] 1.2 Default omitted or explicitly undefined `answerStrategy` to `retrieval-first`; verify existing constructors remain unchanged.
- [x] 1.3 Validate supported values and reject null, non-string values, and unknown strings before source initialization or provider use; verify focused constructor tests.
- [x] 1.4 Add an immutable validated gateway strategy property and verify it is isolated per gateway instance.

## 2. Strategy Orchestration

- [x] 2.1 Preserve the retrieval-first branch for threshold-qualified local answers and verify no provider is invoked.
- [x] 2.2 Add generate-first orchestration that can attempt generation even when the Router result meets `threshold`; verify evidence exists before provider selection.
- [x] 2.3 Preserve existing Router search and threshold fallback behavior for no-evidence generate-first requests; verify a threshold-qualified result returns direct local and a below-threshold result returns llm escalation with not_attempted.
- [x] 2.4 Keep retrieval-only precedence for generate-first and verify no provider is initialized or invoked.
- [x] 2.5 Implement deterministic provider-failure escalation rather than returning a retrieved chunk; verify the existing llm escalation shape is used.

## 3. Execution-Mode Compatibility

- [x] 3.1 Add acceptance tests for retrieval-only plus retrieval-first and retrieval-only plus generate-first.
- [x] 3.2 Add acceptance tests for local-ai plus retrieval-first and local-ai plus generate-first, including remote-provider exclusion.
- [x] 3.3 Add acceptance tests for hybrid plus retrieval-first and hybrid plus generate-first, including local-before-remote fallback.
- [x] 3.4 Verify threshold equality, strategy independence, and no changes to existing execution-mode selection.

## 4. RetrievalContext Integration

- [x] 4.1 Reuse `retrieveContext()` and existing top-K and minConfidence filtering in generate-first; verify no second filtering implementation exists.
- [x] 4.2 Verify generate-first uses existing deterministic ordering, consecutive contextRank, sourceRank, source/document/chunk identity, and evidence references.
- [x] 4.3 Verify filtered-out evidence never reaches provider requests or evidence references.
- [x] 4.4 Verify topK = 1, equal-confidence matches, duplicate evidence, and fewer qualifying matches produce no re-ranking or re-embedding.
- [x] 4.5 Verify source search failure isolation allows successful sources to contribute, source initialization rejects gateway initialization, and neither is misclassified as provider failure.

## 5. Provider Fallback

- [x] 5.1 Reuse existing eligible-provider selection and verify local-ai excludes remote providers.
- [x] 5.2 Reuse existing provider timeout and AbortController behavior for generate-first attempts.
- [x] 5.3 Preserve local-before-remote fallback order in hybrid generate-first.
- [x] 5.4 Record unavailable/no-eligible-provider cases as not attempted and provider initialization/timeouts/invalid/error cases as existing provider attempt metadata; verify source failures remain source diagnostics.
- [x] 5.5 Verify provider cancellation is timeout/provider-error behavior and never becomes direct retrieved-answer fallback.

## 6. Result Metadata

- [x] 6.1 Preserve direct local AskResult fields and omit generation metadata for retrieval-first and no-evidence local fallback.
- [x] 6.2 Preserve generated success metadata including provider, providerType, optional model, attempts, and evidence references.
- [x] 6.3 Preserve llm escalation for no evidence and not_attempted generation metadata.
- [x] 6.4 Preserve llm escalation after generation failure with attempted true, failure outcome, and attempts.
- [x] 6.5 Verify generated confidence is the strongest retained evidence confidence and no calibrated provider-confidence field is invented.

## 7. Metrics and Observability

- [x] 7.1 Verify retrieval-first local success increments local metrics exactly once and avoided-cost estimates remain unchanged.
- [x] 7.2 Verify generate-first success and provider failure count as one llm escalation without local avoided-call accounting.
- [x] 7.3 Verify no-evidence and retrieval-only requests do not add provider-failure or extra request metrics.
- [x] 7.4 Verify hybrid local-provider failure followed by remote success remains one escalation and reports existing attempt metadata.
- [x] 7.5 Verify no dashboards, telemetry services, or persistent analytics are introduced.

## 8. Privacy and Security Tests

- [x] 8.1 Verify retrieval-only never invokes providers under generate-first.
- [x] 8.2 Verify local-ai never invokes remote providers under generate-first.
- [x] 8.3 Verify hybrid invokes remote providers only after existing configured eligible-provider policy.
- [x] 8.4 Verify filtered-out evidence is absent from provider requests and provider evidence references.
- [x] 8.5 Verify no query, evidence, error detail, or credentials are logged or exposed by generation metadata.

## 9. Regression Tests

- [x] 9.1 Add fake-embedding unit tests for retrieval-first default compatibility and direct local threshold behavior.
- [x] 9.2 Add mocked-provider integration tests for generate-first strong and weak matches, no evidence, source and provider initialization failures, search failure isolation, generation failure, timeout, invalid response, fallback, and cancellation.
- [x] 9.3 Add six-combination execution-mode and strategy acceptance tests using mocked providers and fake embeddings, including separate high-confidence and below-threshold no-evidence cases.
- [x] 9.4 Add concurrent gateway.ask() tests for strategy, context, provider requests, and AbortController isolation.
- [x] 9.5 Run the complete Vitest suite and verify existing source, retriever, metrics, provider, and rag-context-quality tests remain green.

## 10. ESM/CJS Package Validation

- [x] 10.1 Build ESM, CJS, and declaration outputs and verify `AnswerStrategy` is publicly consumable.
- [x] 10.2 Add ESM and CJS package-consumer checks for `answerStrategy`, preserving old constructor calls.
- [x] 10.3 Verify no provider, strategy, collector, or orchestration internals leak beyond existing public exports.

## 11. OpenSpec Strict Validation

- [x] 11.1 Run `openspec validate answer-generation-strategy --strict` and verify the change passes without errors.
- [x] 11.2 Resolve any spec, scenario, or dependency validation errors without modifying completed changes or application source.
