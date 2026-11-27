# Proposal

## Why

The SDK needs to demonstrate that its shared semantic retrieval architecture works for structured enterprise records as well as FAQs and documents. A JSON source enables applications to bring locally supplied catalogs, registries, incidents, configurations, and other knowledge records into the existing gateway without changing gateway behavior.

## What Changes

- Add `JsonSource`, a `KnowledgeSource` that maps configured record fields to searchable text and an answer, and delegates indexing and ranking to the existing semantic retriever.
- Add public source configuration for `records`, `searchableFields`, `answerField`, and an optional injected `embeddingService`; use the existing browser embedding service by default. Support escaped dotted object paths for search and answer fields.
- Specify deterministic record projection, strict validation by default, opt-in invalid-record skipping with source-specific diagnostics, source-local identity, empty-input behavior, and atomic embedding/index lifecycle and failure handling.
- Retain record provenance internally and allow opt-in immutable full-record snapshots for future context retrieval while keeping the public knowledge result and gateway response unchanged.
- Document and test an in-memory structured-data example and integration with existing gateway routing and package exports.
- Exclude JSON file or URL loading, connectors to enterprise systems, array traversal and wildcards, filtering, updates, persistence, and new retrieval engines or public context and citation APIs.

## Capabilities

### New Capabilities

- `json-source`: Semantic retrieval over caller-supplied JSON records through the existing knowledge-source contract.

### Modified Capabilities

None. Existing semantic retrieval and gateway requirements remain unchanged.

## Impact

- Adds a source adapter and additive package-root exports for `JsonSource` and its public configuration, JSON, and diagnostic types; no existing public signatures change.
- Reuses the internal `SemanticRetriever`, `EmbeddingService`, and `KnowledgeSource` contracts; adds no new retrieval system or runtime dependency.
- Adds focused validation, retrieval, lifecycle, package-consumer, and gateway integration tests plus a README example.
- The semantic retriever is available in the current code. The existing Markdown capability is specified but its implementation tasks remain incomplete; this change does not depend on or alter that work.