# Tasks

## 1. Provider Contract and Context Boundary

- [x] 1.1 Add the public provider contract, locality classification, provider metadata, generation request/configuration, normalized result, and provenance types; verify provider abstraction tests cover identity, locality, and successful normalization.
- [x] 1.2 Add the gateway-owned context package mapping query and ranked evidence into immutable provider-facing DTOs; verify packaging tests cover evidence ordering, provenance references, and isolation from retrieval objects.
- [x] 1.3 Document the provider contract, configuration boundary, provenance meaning, and confidence semantics; verify examples type-check against the public API.

## 2. Gateway Execution Modes and Answer Flow

- [x] 2.1 Add optional `retrieval-only`, `local-ai`, and `hybrid` gateway configuration with `retrieval-only` as the default; verify mode tests enforce local-only filtering and explicit remote eligibility.
- [x] 2.2 Integrate generation after existing local threshold routing and only when context is non-empty; verify execution tests cover local-answer precedence, threshold escalation, no-context behavior, and retrieval-only compatibility with no provider invocation.
- [x] 2.3 Preserve the existing `AskResult` fields and add only optional generated-answer metadata (`provider`, `providerType`, and `model` when available); verify public API compatibility tests compile existing consumer usage unchanged and metadata contains no credentials or altered confidence semantics.

## 3. Ollama Adapter

- [x] 3.1 Implement the local Ollama adapter using configured model and endpoint settings; verify mocked adapter tests cover request serialization, normalized response, provider identity, and local classification.
- [x] 3.2 Document Ollama endpoint/model configuration and local execution behavior; verify the documented configuration matches adapter tests.

## 4. Azure OpenAI Adapter

- [x] 4.1 Implement the remote Azure OpenAI adapter with explicit endpoint, deployment, API version, and runtime credentials; verify mocked adapter tests cover request serialization, normalized response, provider identity, and missing-configuration rejection before transmission.
- [x] 4.2 Ensure credentials and provider errors are not persisted or exposed in logs, errors, or provenance; verify adapter tests assert secret redaction.
- [x] 4.3 Document Azure configuration, runtime credential handling, and browser credential risks; verify the documented example uses runtime credentials and type-checks.

## 5. Failure Handling and Observability

- [x] 5.1 Normalize unavailable, timeout, rejected-request, invalid-response, and configuration failures; verify tests cover next-provider fallback and final escalation in local-ai and hybrid modes, including that local-ai never attempts remote providers.
- [x] 5.2 Record execution mode, generation attempt, provider identity, provider type, optional selected model identifier, and normalized success/failure outcome; verify tests cover successful and failed metadata, credential exclusion, and unchanged confidence semantics without adding dashboards.

## 6. Integration and Package Compatibility

- [x] 6.1 Export the additive provider, adapter, configuration, and generated-answer types from the package entry point; verify public API and existing consumer tests pass.
- [x] 6.2 Run the full retrieval and gateway regression suite; verify FAQ, JSON, Markdown, SemanticRetriever, RetrievalContext, and existing `ask()` behavior remain unchanged in retrieval-only mode.
- [x] 6.3 Run `npm run test:package`; verify ESM and CJS builds and both package-consumer entry points compile and execute successfully.