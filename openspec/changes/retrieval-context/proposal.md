# Proposal

## Why

The SDK currently reduces each source's semantic search to one `KnowledgeResult`, which discards the additional ranked evidence and provenance already available from `SemanticRetriever.searchMany()`. A supported retrieval-context API will collect that evidence across source types for applications that need to inspect multiple ranked matches, without adding generation or changing today's gateway response.

## What Changes

- Add a retrieval-context model that normalizes ranked evidence from the existing `RetrievalResult` contract.
- Aggregate top-k matches from multiple source adapters while preserving source identity, source-local rank, document identity, metadata, similarity score, and confidence.
- Expose a `SmartAIGateway.retrieveContext(query, limit)` method and readonly result types through the package entry point; keep the collector, registry, and source adapter contracts internal.
- Define deterministic cross-source ordering and explicit behavior for ties, duplicate evidence, empty/fewer-than-k results, source initialization failures, and partial search failures.
- Include summary counts for context size, contributing sources, successful/failed sources, and result coverage without adding dashboards.
- Add gateway compatibility tests proving existing `ask()` results, thresholds, failure handling, metrics, and public response shapes remain unchanged.
- Keep `ask()` responses unchanged and do not add citations or a generation API.

## Capabilities

### New Capabilities

- `retrieval-context`: Collect and deterministically normalize top-k semantic evidence and provenance across context-capable knowledge sources.

### Modified Capabilities

- `smart-ai-gateway`: Add a public multi-source context retrieval method and readonly result types while preserving the existing `ask()` contract.

## Impact

- Adds retrieval-context orchestration and internal adapters that delegate directly to existing `SemanticRetriever.searchMany()` results.
- Requires the built-in FAQ, JSON, and Markdown source implementations to register internal context adapters; their public constructors, `KnowledgeSource` shape, and single-result search behavior remain unchanged.
- Adds the supported gateway method and public readonly context result types without changing embeddings, source indexing, retrieval ranking, gateway `ask()` responses, or dependencies.
- Adds focused top-k, ordering, provenance, multi-source, failure, gateway compatibility, and API stability tests.