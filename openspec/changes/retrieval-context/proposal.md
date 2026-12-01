# Proposal

## Why

The SDK currently reduces each source's semantic search to one `KnowledgeResult`, which discards the additional ranked evidence and provenance already available from `SemanticRetriever.searchMany()`. An internal retrieval-context capability will collect that evidence across source types as a stable foundation for later context packaging, diagnostics, citations, and provider workflows without adding generation or changing today's gateway response.

## What Changes

- Add an internal retrieval-context model that normalizes ranked evidence from the existing `RetrievalResult` contract.
- Aggregate top-k matches from multiple source adapters while preserving source identity, source-local rank, document identity, metadata, similarity score, and confidence.
- Define deterministic cross-source ordering and explicit behavior for ties, duplicate evidence, empty/fewer-than-k results, source initialization failures, and partial search failures.
- Include internal summary counts for context size, contributing sources, successful/failed sources, and result coverage to support future diagnostics without adding dashboards.
- Add gateway compatibility tests proving existing `ask()` results, thresholds, failure handling, metrics, and public response shapes remain unchanged.
- Keep retrieval context and diagnostics internal; expose no new citations, context fields, or generation API.

## Capabilities

### New Capabilities

- `retrieval-context`: Collect and deterministically normalize top-k semantic evidence and provenance across context-capable knowledge sources.

### Modified Capabilities

None. Existing semantic retrieval, source, and gateway contracts remain unchanged.

## Impact

- Adds internal retrieval-context orchestration and adapters that delegate directly to existing `SemanticRetriever.searchMany()` results.
- Requires the built-in FAQ, JSON, and Markdown source implementations to register internal context adapters; their public constructors, `KnowledgeSource` shape, and single-result search behavior remain unchanged.
- Changes no embeddings, source indexing, retrieval ranking, gateway response, or package-root exports, and adds no external dependency.
- Adds focused top-k, ordering, provenance, multi-source, failure, gateway compatibility, and API stability tests.