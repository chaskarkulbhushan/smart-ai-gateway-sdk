# Proposal

## Why

Ranked retrieval context can contain matches that are substantially less relevant than the user's question. Passing those matches to local or remote generation models adds noise, prompt size, latency, token cost, and unsupported-answer risk.

This change adds a configurable evidence-selection step so applications can retain only sufficiently relevant matches while preserving the SDK's existing answer routing and ranking behavior.

## What Changes

- Add an optional `retrievalContext` gateway configuration containing `topK` and `minConfidence`.
- Add a source-agnostic confidence filter applied to ranked retrieval evidence after aggregation and before provider request packaging.
- Keep the existing answer acceptance `threshold` independent from context relevance filtering.
- Preserve the existing global top-k ranking and `ContextMatch` provenance for retained evidence, while reassigning retained matches to consecutive one-based `contextRank` values.
- Add backward-compatible context diagnostics for candidate, retained, filtered, contributing-source, and evidence-size counts.
- Prevent provider generation when filtering removes all evidence, preserving the existing escalation result as `not_attempted` and without provider-failure or metrics changes.
- Preserve retrieval-only behavior, execution modes, provider fallback, metrics, source contracts, and provider-specific generation logic.
- Do not change cosine similarity, `SemanticRetriever` confidence calculation, source indexing, ranking algorithms, or public provider adapters.

## Capabilities

### New Capabilities

- `rag-context-quality`: Define configurable, source-agnostic filtering and selection of retrieval evidence by minimum confidence.

### Modified Capabilities

- `smart-ai-gateway`: Add optional retrieval-context configuration and integrate filtered context with generation while preserving `ask()` and retrieval-only routing.

## Impact

- Public API: additive optional fields on `SmartAIGatewayOptions` and additive readonly diagnostics fields; no constructor or `ask()` shape regression.
- Core: gateway constructor validation, context collection/filtering pipeline, and generation evidence selection are affected.
- Providers: only the evidence list passed to provider adapters changes; provider-specific request and fallback code remains unchanged.
- Sources: no source contract or indexing changes; FAQ, JSON, Markdown, and future context adapters remain source agnostic.
- Tests: configuration validation, filtering boundaries, top-k semantics, provenance, empty evidence, provider fallback, diagnostics, package exports, and deterministic 30-50 query evaluation coverage.
- Dependencies: no new runtime dependency or retrieval engine.

## Non-goals

- Answer generation strategy changes or generate-first behavior.
- `PromptBuilder`, new embedding models, or provider-specific prompt construction changes.
- BM25, reranking, vector databases, ANN/HNSW, persistent embedding caches, or new retrieval algorithms.
- Tool calling, MCP, agent workflows, chat memory, streaming, UI changes, or new provider adapters.
