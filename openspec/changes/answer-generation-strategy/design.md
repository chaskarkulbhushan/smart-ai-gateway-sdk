# Design

## Context

See [proposal.md](proposal.md) for motivation and the existing specs for durable gateway behavior. `SmartAIGateway.ask()` currently initializes sources, performs `Router.search(question)`, returns a direct local answer above `threshold`, or calls provider generation after context retrieval. Context retrieval uses the existing `collectRetrievalContext()` pipeline and rag-context-quality filtering. Provider fallback is centralized in `SmartAIGateway.generateOrEscalate()` and `selectEligibleProviders()`.

This change adds answer policy but does not alter retrieval, provider adapter, source, or prompt construction contracts.

## Goals / Non-Goals

**Goals:**
- Add an additive `answerStrategy` public configuration.
- Preserve retrieval-first by default.
- Add generate-first orchestration for strong and weak local matches when generation is permitted and evidence qualifies.
- Preserve execution-mode locality, provider fallback, provenance, metrics, privacy, and AskResult compatibility.
- Reuse existing Router, RetrievalContext, filtering, provider packaging, timeout, and fallback mechanisms.

**Non-Goals:**
- Add a retrieval engine, reranker, cache, PromptBuilder, or provider-specific strategy flag.
- Change source indexing, cosine confidence, provider APIs, or provider implementations.
- Add streaming, tools, memory, agents, MCP, dashboards, or UI behavior.

## Decisions

### Public configuration

Add:

```ts
export type AnswerStrategy = "retrieval-first" | "generate-first";

export interface SmartAIGatewayOptions {
  answerStrategy?: AnswerStrategy;
  // existing fields
}
```

Store a validated readonly `answerStrategy` on `SmartAIGateway`, defaulting to `retrieval-first`. Validate it before source initialization or provider use:
- omitted or `undefined`: `retrieval-first`;
- only exact supported strings;
- null or non-string values: `TypeError`;
- unknown strings: `TypeError` or a stable `RangeError` message.

The proposed field is additive and no existing constructor calls require modification.

### Retrieval-first flow

Preserve the current branch exactly:

```text
initialize()
  -> router.search(question)
  -> confidence >= threshold: record local answer and return
  -> otherwise: existing generateOrEscalate()
```

For retrieval-only, no providers are selected. Context relevance filtering does not alter local routing.

### Generate-first flow

Generate-first uses two existing read operations:

```text
initialize()
  -> router.search(question)             // preserve local fallback and threshold result
  -> if executionMode is retrieval-only:
       return existing retrieval behavior
  -> retrieveContext(question)           // existing topK, filtering, provenance
  -> if eligible providers exist AND context.matches is non-empty:
       package and run existing provider fallback loop
  -> otherwise:
       return existing local answer if routed confidence >= threshold
       else return standardized llm escalation with not_attempted
```

Generate-first deliberately accepts a duplicate retrieval pass: `Router.search()` retrieves the best local result, and `retrieveContext()` performs the evidence collection needed for generation. This means generate-first can perform both operations for one `ask()` call. Reusing the existing context pipeline is smaller and safer than trying to normalize Router and context results into one common internal representation. It does not add embedding, ranking, cache, retrieval reuse, or provider changes in this sprint.

Generate-first is not applied in retrieval-only mode. Execution mode takes precedence.

### Fallback decision

Choose **standardized escalation after generation failure**. If qualifying evidence exists but every eligible provider fails, times out, is invalid, or is unavailable after provider selection, return an llm escalation result with existing failure metadata rather than returning the best retrieved answer.

Reasons:
- Avoid silently mixing two answer policies.
- Preserve existing AskResult llm escalation semantics.
- Keep provider failure observable through existing attempts metadata.
- Avoid presenting a direct retrieved chunk as a successful provider result after generation failed.
- Preserve backward-compatible privacy and metrics behavior.

If there is no evidence or no eligible provider, preserve no-evidence behavior. No eligible provider means `generation.attempted=false`, `outcome="not_attempted"`; actual provider attempts mean `outcome="failure"`.

No configureable fallback framework is added.

### Strategy and execution-mode matrix

| Execution mode | retrieval-first | generate-first |
|---|---|---|
| retrieval-only | Existing direct local/escalation behavior | Accepted; retrieval-only takes precedence, no provider |
| local-ai | Existing local-first behavior | Qualifying context + local providers only |
| hybrid | Existing local-first and local-before-remote fallback | Qualifying context + existing local-before-remote fallback |

Remote providers remain eligible only in hybrid mode and only through `selectEligibleProviders()`.

### Context integration

Generate-first calls `retrieveContext(question)` once. Existing implementation applies topK, minConfidence, deterministic merge, consecutive contextRank, source identity, document/chunk identity, and provenance. `packageRetrievalContext()` converts only retained matches to provider evidence.

No provider receives filtered-out evidence. No provider performs retrieval. Provider request execution mode, timeout, temperature, and maxTokens remain unchanged.

### Result semantics

Generated success remains:
- `answer`: generated text;
- `source: "llm"`;
- `confidence`: strongest qualifying retained context confidence;
- existing `reason: "Generated answer"`;
- existing generation provider/model/attempt/evidence metadata.

Direct local fallback remains source `local` and omits generation metadata.

Escalation remains source `llm` and answer empty:
- no qualifying evidence or no eligible provider: `not_attempted`;
- actual provider attempts all fail: `attempted=true`, `outcome="failure"`;
- existing failure details remain in attempts.

No new model-confidence field is added. Retained cosine-derived confidence is evidence confidence, not calibrated generated-answer correctness.

### Metrics

Preserve `MetricsCollector` semantics:
- direct local answer: `recordLocalAnswer()` once, avoiding-call estimate and cost remain applicable;
- successful or failed provider generation: `recordEscalation()` once;
- no evidence or retrieval-only escalation: existing escalation count once;
- no provider attempt: no provider-failure metric or extra request count;
- provider timeout, invalid response, fallback success/failure: provider attempts remain generation metadata only.

There is no separate generation counters or dashboard.

### Privacy and concurrency

No strategy decision, provider result, request signal, or context is stored on shared mutable gateway state. Each `ask()` call creates provider timeout controller and request objects locally. Source initialization remains gateway lifetime state. Filtered evidence is only passed to eligible providers.

Retrieval-only never selects providers. local-ai filters remote providers. hybrid remote providers remain explicitly configured and retain local-first ordering.

## Alternatives Considered

- **Reuse `threshold` for generate-first suppression:** rejected because threshold and context relevance remain independent.
- **Return retrieved answer after provider failure:** rejected because it silently mixes direct and generated answer policies and weakens deterministic failure observability.
- **Skip Router search in generate-first:** rejected because existing local no-evidence fallback and threshold semantics should remain reusable.
- **Retrieve context once and derive local answer from context evidence:** rejected because it would change Router and source answer semantics and map context content imperfectly.
- **Add a configurable generation fallback framework:** rejected as beyond this sprint and unnecessary because existing provider fallback loop already covers provider selection and failure.
- **Add an answerStrategy field to ProviderAdapter or ProviderGenerationRequest:** rejected because providers need no strategy awareness and gateway-owned orchestration is sufficient.

## Risks / Trade-offs

- [Generate-first may repeat retrieval work] -> Explicitly accept `Router.search()` plus `retrieveContext()` for the current sprint; no cache, retrieval reuse, or retrieval redesign is introduced.
- [Strong local result plus context can generate a different answer] -> Generate-first explicitly defines provider generation as precedence when evidence exists.
- [Provider failure may yield no answer despite useful retrieval evidence] -> Standard escalation avoids silently changing answer strategy and preserves provider observability.
- [Context can contain evidence that is relevant but insufficient] -> Existing minConfidence filtering remains the only relevance gate; no reranking or calibrated correctness is introduced.
- [Concurrent generation can increase WebLLM pressure] -> Existing WebLLM provider queue, timeout, and gateway fallback remain unchanged.

## Migration Plan

1. Add `AnswerStrategy` public type and constructor validation.
2. Store the defaulted strategy and branch `ask()` orchestration for generate-first.
3. Reuse existing context retrieval, provider eligibility, timeout, fallback, and evidence packaging.
4. Add strategy matrix, no-evidence, failure, provenance, metrics, privacy, concurrency, and package tests.
5. Run the complete Vitest suite, package smoke checks, and strict OpenSpec validation.

Rollback removes strategy validation and the generate-first branch, restoring the existing retrieval-first `ask()` flow. Existing retrieval context, provider fallback, metrics, source contracts, and providers remain unchanged.
