# Design

## Context

See proposal.md for the motivation and capability scope. The current gateway routes `ask()` through local sources and returns either a threshold-qualified answer or an LLM escalation decision. `retrieveContext()` separately returns ranked evidence with provenance and diagnostics. The design must preserve both APIs and keep provider code outside the source and semantic retrieval layers.

## Goals / Non-Goals

**Goals:**
- Add opt-in generation without changing the default answer path.
- Keep provider selection, eligibility, timeout, fallback, and request metadata under gateway control.
- Keep provider inputs independent of source instances and retrieval internals.
- Support local Ollama and explicitly configured remote Azure OpenAI without introducing a runtime-only server dependency.

**Non-Goals:**
- Changing how sources index, search, rank, or construct `RetrievalContext`.
- Adding tools, agents, memory, streaming, provider marketplaces, or dashboards.
- Providing a browser-safe way to store long-lived remote credentials.

## Decisions

### Execution mode is an optional gateway setting

Use the literal modes `retrieval-only`, `local-ai`, and `hybrid`. Omission resolves to `retrieval-only`, which follows the existing `ask()` route and never calls a model. `local-ai` filters to providers classified as local. `hybrid` prefers configured local providers, then permits configured remote providers as fallback. Reject invalid mode/provider combinations during gateway configuration rather than discovering them after sending request data.

Alternative considered: infer behavior from which provider adapters happen to be registered. Explicit mode is preferable because it makes network behavior visible and gives the default a stable, backwards-compatible meaning.

### Preserve local routing before generation

In opted-in modes, run the existing local answer routing first. A threshold-qualified local answer returns immediately and does not invoke a provider. If routing escalates, collect a bounded `RetrievalContext`; generate only when it contains evidence. This avoids changing local answer selection and prevents unsupported free-form generation when retrieval returns nothing.

The current flow may perform retrieval twice on a generation request: once for local routing and again when collecting the generation context. This is an acceptable tradeoff for this release. A future version may share retrieval outputs between routing and context collection, but that optimization must not alter retrieval ranking, thresholds, source ordering, or confidence semantics. Do not introduce retrieval reuse or change retrieval internals in this change.

Alternative considered: always generate from context and use the local router only as a fallback. That changes threshold behavior and can replace established FAQ answers with model paraphrases, so it is not selected.

### Separate public provider DTOs from retrieval models

The gateway maps `RetrievalContext.matches` into an immutable provider request containing the query, ordered evidence entries, explicit source/document/optional chunk references, and request execution settings. Preserve ascending `contextRank` order. Include only the provenance fields required for traceability; do not pass `ContextMatch`, diagnostics, source metadata objects, source instances, or retriever state directly. Keep provider-specific prompt formatting and HTTP serialization inside each adapter.

Alternative considered: pass `RetrievalContext` directly to each provider. That couples adapters to evolving retrieval internals and exposes diagnostics and arbitrary metadata unnecessarily.

Future extension point only: a later architecture may place a `PromptBuilder` between `RetrievalContext` packaging and `ProviderAdapter` to centralize prompt composition and avoid provider-specific prompt duplication across Ollama, Azure OpenAI, OpenAI, Anthropic, and Gemini. `PromptBuilder` is not part of this sprint: this change adds no interface, implementation, task, or public API for it.

### Use a small provider-neutral adapter contract

The public contract consists of stable provider identity, locality classification, readonly provider metadata, and asynchronous `generate(request)` returning normalized answer text plus provider identity and any validated evidence references. Internal generated-answer metadata retains provider identity, provider type (`local` or `remote`), and the selected model identifier when available. Such metadata is additive to the existing `AskResult`; it does not change required fields or confidence semantics and never contains credentials. Provider identity and locality are adapter declarations, not inferred from endpoint URLs. A custom adapter must declare its locality so the gateway can enforce mode filtering. Adapter-specific configuration remains in the adapter; per-request generation settings are separate from provider credentials and endpoint configuration.

Alternative considered: a provider registry with capability negotiation and transport plugins. That adds indirection without a current multi-transport requirement; a provider list on gateway configuration is enough for the initial providers and future adapters.

### Keep provenance honest and confidence retrieval-based

Track the evidence references supplied to each generation request as answer provenance. If an adapter returns citations, retain only references present in that request. Provenance means evidence was supplied, not that every generated claim is entailed by it. Preserve the existing numeric answer confidence as the highest confidence among supplied retrieval matches; never interpret a model self-score as calibrated confidence. Generated answers use the existing LLM source category and carry additive generation metadata for provider identity and provenance.

Alternative considered: assign a synthetic confidence to model text or use the model's self-reported score. Neither is comparable to existing retrieval confidence and could imply unsupported certainty.

### Centralize eligibility, timeouts, fallback, and observability

The gateway attempts eligible providers sequentially in declared priority, with local providers before remote providers in hybrid mode. Apply the configured request timeout using cancellation where supported. Classify unavailable, timeout, rejected/invalid response, and configuration failures in generation metadata; continue to the next eligible provider, then return the existing escalation shape if none succeeds. `local-ai` never falls back to remote. Record mode, attempt state, provider identity, and normalized outcome internally; do not add dashboards or log query text, evidence, credentials, or raw provider errors that may contain them.

Alternative considered: let adapters own cross-provider fallback. That makes locality policy and privacy behavior provider-specific and difficult to audit.

### Keep transport dependencies browser-compatible

Implement the initial HTTP adapters on the platform `fetch` API and mock transport in tests. Ollama is local by declared provider identity and configured endpoint. Azure OpenAI is remote and requires endpoint, deployment, API version, and a runtime credential source. Do not persist credentials or include them in errors. Browser consumers should use short-lived credentials or a trusted host/backend; a long-lived API key embedded in browser code cannot be protected by the SDK.

Alternative considered: add a provider SDK dependency. Native fetch avoids increasing bundle weight and reduces ESM/CJS and browser compatibility risk for the two HTTP integrations.

## Risks / Trade-offs

- **A second search may run on generation requests** → Accept this tradeoff for this release; a future retrieval-reuse optimization may share routing and context results only if ranking, thresholds, source ordering, and confidence semantics remain unchanged.
- **Hybrid mode can transmit private evidence remotely** → Require explicit remote provider configuration and hybrid mode, attempt local providers first, and never enable remote fallback implicitly.
- **Model output can be unsupported despite attached evidence** → Preserve evidence provenance without claiming entailment; retain retrieval confidence semantics and clearly identify the result as generated.
- **Browser credentials may be exposed by host applications** → Accept runtime credentials, never persist or log them, and document the need for short-lived credentials or a trusted backend.
- **Provider APIs and error formats differ** → Normalize adapter outputs and failure categories at the adapter boundary; cover each adapter with mocked transport tests.

## Migration Plan

1. Add provider contracts, generated-answer metadata, and adapter exports additively.
2. Add optional execution and provider configuration; omitted mode remains `retrieval-only` and requires no provider configuration.
3. Implement and test Ollama and Azure OpenAI adapters, then enable gateway generation only for opted-in modes.
4. Verify existing retrieval and `ask()` behavior, package consumers, and both ESM and CJS outputs.
5. Rollback by removing opt-in provider configuration; existing applications continue using retrieval-only behavior without source or index migration.