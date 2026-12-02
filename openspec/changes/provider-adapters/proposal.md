# Proposal

## Why

The SDK can retrieve and rank local evidence, but applications still need to assemble prompts and invoke models themselves. Adding opt-in provider-backed answer generation makes the gateway useful as an AI Gateway Platform without surrendering its retrieval-first design or sending knowledge to a model by default.

## What Changes

- Add a provider-neutral generation contract that consumes a query, packaged `RetrievalContext`, and execution configuration, then returns a generated answer with provider identity, provider type, optional model identifier, and answer provenance as additive metadata.
- Add gateway execution modes for `retrieval-only`, `local-ai`, and `hybrid`, with `retrieval-only` as the backward-compatible default.
- Define initial Ollama and Azure OpenAI adapters; require explicit configuration for remote generation and ensure providers never perform retrieval.
- Define context packaging, evidence order, threshold/escalation interaction, confidence semantics, provider failures, fallback behavior, and generation observability.
- Document separate retrieval passes as an acceptable release tradeoff and a future prompt-composition extension point; neither changes behavior or adds implementation scope in this change.
- Preserve existing retrieval APIs and behavior; do not change source implementations or `SemanticRetriever` internals.

## Capabilities

### New Capabilities
- `provider-generation`: Opt-in, retrieval-grounded answer generation through provider-neutral adapters, initially Ollama and Azure OpenAI.

### Modified Capabilities
- `smart-ai-gateway`: Add execution-mode configuration and generated-answer routing while preserving retrieval-only defaults and existing retrieval behavior.

## Impact

- Public API: gateway options, provider adapter/configuration contracts, generated answer result/provenance types, and provider exports.
- Runtime: gateway answer flow, context packaging, Ollama local integration, Azure OpenAI remote integration, and internal generation metrics.
- Tests/build: provider and mode behavior, additive generated-answer metadata compatibility, context packaging/fallback, and ESM/CJS package consumption.
- No changes to retrieval source contracts, retrieval ranking, `RetrievalContext` shape, or `SemanticRetriever` internals; no dashboards or agent/tool workflows.