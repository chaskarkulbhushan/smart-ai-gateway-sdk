# Design

## Context

See [proposal.md](proposal.md) for motivation and scope. The current [FAQSource](../../../src/sources/FAQSource.ts) owns FAQ copying, initialization/retry state, document embeddings, cosine ranking, confidence conversion, and mapping to `KnowledgeResult`. The gateway-facing contract remains [KnowledgeSource](../../../src/sources/KnowledgeSource.ts), and [cosineSimilarity](../../../src/utils/cosineSimilarity.ts) already provides the current scoring primitive.

The FAQ index is in memory and has no persisted format to migrate. Its current behavior, especially first-entry tie-breaking and confidence mapping, is the compatibility baseline. New requirements are defined in the `semantic-retrieval` and `markdown-source` capability specs.

## Goals / Non-Goals

**Goals:**
- Centralize embedding, index lifecycle, ranking, confidence transformation, and top-k selection behind an internal retrieval boundary.
- Keep source-specific parsing and public `KnowledgeSource` mapping in source adapters.
- Preserve existing FAQ constructor and result behavior, existing gateway routing, and all current package exports.
- Add Markdown source configuration and exports additively; do not export retrieval internals.
- Carry document identity and metadata through indexing and retrieval without changing the public `KnowledgeResult` or `AskResult` shapes.

**Non-Goals:**
- Introducing incremental index mutation, persisted indexes, caching policy, or ANN retrieval.
- Returning provenance or citations through the public gateway response.
- Building an inheritance framework for sources before at least one further source demonstrates that it removes meaningful duplication.

## Decisions

### Internal retrieval module

Add an internal `src/retrieval/` module with these conceptual contracts:

```text
SourceDocument<TPayload, TMetadata>
  id: stable source-local identity
  text: searchable text
  payload: source-specific result data
  metadata: provenance and retrieval context

IndexedDocument<TPayload, TMetadata>
  source document fields + embedding vector

RetrievalResult<TPayload, TMetadata>
  document: matched indexed document
  score: raw similarity score
  confidence: normalized confidence
  rank: one-based deterministic result position

SemanticRetriever<TPayload, TMetadata>
  initialize(documents)
  search(query)
  searchMany(query, limit)
```

`SemanticRetriever` owns document embedding, index initialization/retry, query embedding, similarity evaluation, confidence transformation, sorting, and top-k selection. It does not own Markdown/FAQ parsing, gateway thresholds, source naming, metrics, or public response construction.

`IndexedDocument` is internal and readonly after index construction. It contains the source-local id, searchable text, payload, metadata, and vector. `RetrievalResult.score` remains separate from normalized `confidence`; the vector is not included in the public knowledge result.

### Scoring and ordering

Keep the existing cosine implementation and use its raw clamped cosine value as `score`. The confidence transform for FAQ and Markdown remains `(score + 1) / 2`, preserving FAQ behavior. A finite zero-magnitude vector has score 0 and confidence 0.5. The result mapper does not reinterpret score as a calibrated probability.

Validate all document and query embedding components as finite numbers. All document vectors in an index MUST have one consistent length, and the query vector MUST match it; invalid values or dimensions throw `RangeError`. A zero-length or all-zero vector is finite and valid when all compared vectors use the same dimension.

`search(query)` is the first result of the same ordering used by `searchMany(query, 1)`. `searchMany` accepts a finite, non-negative integer limit and throws `RangeError` before initialization or query embedding for invalid limits. A zero limit returns an empty list without initialization or query embedding; a limit larger than the collection returns every document. Results sort by descending score, then original document order, and receive one-based ranks after sorting. Explicit ordering avoids relying on incidental completion order from concurrent embedding calls.

Do not add independent confidence policies for Markdown in this change. A later source with a different score domain can supply an internal transform without changing `KnowledgeSource`.

### Index lifecycle and embedding

The retriever copies source document descriptors on initialization, embeds each searchable text once, validates the complete vector set, and atomically installs the completed index. Concurrent initialization calls share one promise and one document-embedding run. A search on an uninitialized, non-empty source initializes before embedding the query.

If a document embedding rejects or produces an invalid vector, initialization rejects and no partial or prior uninitialized index becomes visible. The in-flight promise is cleared so a later call retries construction. A query-embedding failure rejects the search without invalidating a completed document index. Empty document input completes without requesting document or query embeddings, and search returns `null` or an empty result list according to the called method.

Keep the existing injected `EmbeddingService` and default `BrowserEmbeddingService` behavior. The retriever calls `getEmbedding` rather than adding a second model lifecycle. Model sharing remains owned by `BrowserEmbeddingService`.

### Source adapters and data flow

```text
Application
  |
  v
SmartAIGateway -> Router -> KnowledgeSource[]
                              |             |
                              v             v
                          FAQSource    MarkdownSource
                              |             |
                              +------v------+
                                SemanticRetriever
                                      |
                         EmbeddingService + cosine score
                                      |
                         RetrievalResult<TPayload, TMetadata>
                              |             |
                   map FAQ answer    map Markdown chunk
                              |             |
                              +----> KnowledgeResult
```

FAQ source flow:

```text
FAQEntry[] -> { id, question text, answer payload, FAQ metadata }
           -> SemanticRetriever.initialize()
query      -> SemanticRetriever.search()
           -> answer payload + existing normalized confidence
           -> KnowledgeResult
```

Markdown source flow:

```text
Markdown documents -> parser tokens -> heading-section chunks
                    -> { id, searchable text, chunk payload, document/heading metadata }
                    -> SemanticRetriever.initialize()
query               -> SemanticRetriever.search()
                    -> matched chunk text + confidence
                    -> KnowledgeResult
```

Keep source-specific mapping in each source. Do not create a shared base class yet: two implementations are sufficient to share the retrieval engine, but not enough evidence to establish a useful inheritance contract.

### Markdown public contract

Expose the following additive source-specific types from the package root while keeping retrieval types private:

```text
MarkdownDocument
  id?: string
  content: string
  reference?: string
  metadata?: Readonly<Record<string, unknown>>

MarkdownSourceOptions
  documents: MarkdownDocument[]
  embeddingService?: EmbeddingService

MarkdownSource
  constructor(options: MarkdownSourceOptions)
  initialize(): Promise<void>
  search(query: string): Promise<KnowledgeResult | null>
  getName(): "MarkdownSource"
```

`content` is required. `id` is stable within the source when supplied; otherwise a deterministic id is generated from document registration order. `reference` is optional provenance text. Missing metadata is treated as an empty object. No existing public export or signature changes.

### Markdown parsing and chunking

Use `markdown-it` behind a Markdown-source-local adapter. It provides browser-compatible parsing plus native ESM, CommonJS, and matching TypeScript declarations, which fits the package's current dual import/require strategy without a module-format bridge. Keep the parser adapter replaceable without changing retrieval or public source contracts. Validate license, browser operation, declarations, both bundle formats, and measured package-size impact during implementation.

Parse documents into ordered block tokens with source line maps. Every ATX or setext heading closes the current section and starts a new chunk at the heading's source line. A heading-only section remains a chunk. Skipped heading levels create no placeholders; repeated or shallower headings replace the active path at that level and deeper. The heading path is retained in metadata and prefixed to searchable text, but chunk identity and the public answer remain source-derived.

Non-whitespace content before the first heading becomes a preamble chunk. A non-empty document with no heading becomes one chunk. Whitespace-only documents produce no chunks and no embeddings. Every chunk answer is the corresponding raw Markdown source slice with CRLF/CR normalized to LF and boundary-only blank lines removed; the parser does not render HTML or generate replacement prose. Heading syntax, paragraph Markdown, inline delimiters, fenced-code markers, code info strings, and code bodies remain intact.

Generated chunk ids are deterministic from document id or generated identity plus chunk order. Metadata includes document id, reference, consumer metadata, heading path, heading depth, and chunk ordinal. Searchable text may flatten token content for embedding, but the returned `answer` always uses the preserved source slice.

### Metadata and provenance

Use a readonly generic metadata record. Markdown metadata includes document id, reference, consumer metadata, heading path, heading depth, and chunk ordinal; FAQ metadata may include its entry identity. Metadata travels with `IndexedDocument` and `RetrievalResult` and is used by the source adapter, but `KnowledgeResult` remains `{ answer, confidence }`. This provides a provenance foundation without prematurely committing to a public citation schema.

### Package boundary

Keep retrieval types and implementation out of `src/index.ts`. Export `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument`. Preserve every current export and declaration. Add a public API test that compares all existing exports and confirms the additive Markdown API; add declaration/build consumer coverage for both ESM and CommonJS to ensure internal retrieval types do not leak unintentionally.

### Migration plan

1. Add generic source/index/result contracts, score transformation, and deterministic ordering with unit tests.
2. Implement retriever initialization, retry, empty-index behavior, `search`, and `searchMany`.
3. Adapt `FAQSource` to provide documents and map results. Keep constructor options, name, empty behavior, current confidence formula, ties, and public response unchanged; run the existing FAQ tests before proceeding.
4. Add the Markdown parser adapter, chunking, metadata, `MarkdownSource`, and package-root exports.
5. Add Markdown parser, chunking, semantic-match, package-consumer, and public API tests; then run the full suite, type check, and build.

Rollback requires no persisted data migration. Revert the FAQ adapter to its prior implementation and remove the additive Markdown export/source if necessary; existing consumers retain the old contracts. Remove unused retrieval modules if rollback restores the prior implementation; never expose a new internal API during rollback.

## Risks / Trade-offs

- [FAQ behavior can drift during extraction] -> Capture current answers, confidence values, empty behavior, failure retry, and tie-breaking in characterization tests before replacing the implementation.
- [Cosine-derived confidence is not a calibrated probability] -> Preserve the existing transform exactly and document that score and confidence are distinct; do not claim probabilistic meaning.
- [Markdown parsing increases dependency and bundle size] -> Measure the built package, validate browser compatibility and license, and keep parsing isolated behind a source-local adapter.
- [Heading chunks can omit parent prose from child matches] -> Prefix the complete heading path in searchable text and retain it in metadata; test nested headings explicitly.
- [Large Markdown files create many in-memory vectors] -> Keep chunking deterministic, test representative document sizes, and defer persistence/ANN until measured scale requires it.
- [Generic metadata can become an accidental public contract] -> Keep metadata and retrieval types internal and do not add fields to current public result types.
- [Concurrent embedding completion could reorder index entries] -> Preserve the source input order when collecting embeddings and use that order as the stable tie-break.

## Open Questions

None. Parser compatibility and bundle-size checks are validation gates for the selected parser approach, not decisions deferred to implementation.