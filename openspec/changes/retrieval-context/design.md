# Design

## Context

See [proposal.md](proposal.md) for motivation and [specs/retrieval-context/spec.md](specs/retrieval-context/spec.md) for the behavior contract. `SemanticRetriever.searchMany(query, limit)` already returns source-local ranked `RetrievalResult`s with raw score, confidence, document identity, and metadata. FAQSource, JsonSource, and MarkdownSource each own a private retriever and map one result to the existing public `KnowledgeResult`. `KnowledgeSource` has no top-k or provenance method, and `SmartAIGateway.ask()` intentionally returns one winner.

## Goals / Non-Goals

**Goals:**
- Normalize only context evidence and provenance; leave embedding, index lifecycle, and per-source ranking to existing source retrievers.
- Support multiple instances of built-in sources and future source adapters through a public gateway context API.
- Keep `SmartAIGateway.ask()`, `Router`, and source contracts unchanged; expose only readonly result types, not adapter or collector APIs.

**Non-Goals:**
- Adding top-k behavior to `KnowledgeSource`, changing Router selection, or having `ask()` construct or return a context.
- Deduplicating evidence, computing new similarity/confidence values, or exposing raw indexed documents and embedding vectors.
- Treating arbitrary consumer-defined `KnowledgeSource`s as context-capable without an internal adapter.

## Decisions

### Public context models

Expose the readonly context result types through the package root while keeping adapter and collector contracts internal to `src/retrieval/`:

```ts
interface ContextMatch {
  evidence: string;
  sourceName: string;
  sourceIndex: number;
  sourceMetadata: Readonly<Record<string, unknown>>;
  documentId: string;
  chunkId: string | undefined;
  retrievalDocumentId: string;
  documentMetadata: Readonly<Record<string, unknown>>;
  sourceRank: number;
  contextRank: number;
  score: number;
  confidence: number;
}

interface ContextDiagnostics {
  participatingSourceCount: number;
  successfulSourceCount: number;
  failedSourceCount: number;
  contributingSourceCount: number;
  matchCount: number;
  evidenceCharacterCount: number;
  sourceCoverage: number;
  failures: readonly { sourceName: string; sourceIndex: number; code: "search_failed" }[];
}

interface RetrievalContext {
  query: string;
  matches: readonly ContextMatch[];
  diagnostics: ContextDiagnostics;
}
```

Freeze package, matches, summary, failures, and metadata snapshots at construction. `sourceIndex` is the zero-based registration position among context-capable source instances passed to a collection call. `sourceRank` is the one-based `RetrievalResult.rank`; `contextRank` is reassigned one-based after the global merge. `retrievalDocumentId` preserves the retriever document id. The source-owned adapter maps a logical `documentId`, falling back to that retrieval id; it maps `chunkId` when its source has a chunk identity (Markdown uses its retrieval document id) and otherwise uses `undefined`. Current built-ins have no source-level metadata configuration, so `sourceMetadata` is an immutable empty object; document-level metadata remains the original opaque source metadata, normalized from absent to an empty object. The public result models are exported as types from `src/index.ts`; adapter and collector types and functions stay outside generated public declarations.

`evidence` is the exact answer string the source would return for that matched document: FAQ answer payload, JSON answer payload, or Markdown's preserved source slice. This yields useful context text without including search-only projections or reinterpreting private payload formats in the collector. Keep score and confidence exactly as returned; do not include vector data, the full `RetrievalResult`, or retriever instances in the package.

### Context adapter registry

Add an internal `ContextSourceAdapter<TPayload, TMetadata>` contract with:

```text
initialize(): Promise<void>
searchMany(query, limit): Promise<readonly RetrievalResult<TPayload, TMetadata>[]>
mapResult(result): { evidence, documentId?, chunkId?, documentMetadata }
sourceName: string
sourceMetadata: readonly record
```

Keep adapters in a module-private `WeakMap<KnowledgeSource, ContextSourceAdapter>`. Each built-in source registers one adapter against its instance during construction. Adapter closures can access their source's existing private retriever; no new public method, `KnowledgeSource` member, or package export is required. The collector resolves only registered adapters from the supplied source registrations; unsupported custom sources are not participants and are not counted. A future source participates by registering an adapter that maps its own payload and provenance to the normalized contract.

Put source-specific mapping in the source-owned adapters, not in `RetrievalContextCollector`. FAQ maps `payload.answer` and uses the retrieval id as its document id. JSON maps its answer payload and record metadata, with the retrieval id as the generic document identity. Markdown maps its preserved answer, `metadata.documentId`, the retrieval id as chunk identity, and all existing document/heading metadata. Source metadata is currently empty for all three adapters. This keeps the aggregation algorithm generic while preserving current source-specific answer semantics.

Alternatives considered:
- Adding `searchMany` to `KnowledgeSource` would force every consumer source to implement retrieval internals and would change a public contract; rejected.
- Making each source's retriever public or adding public context methods would expose internal retrieval APIs; rejected.
- Branching on `instanceof FAQSource | JsonSource | MarkdownSource` in the collector would couple aggregation to built-in types and block extension; rejected.
- Rebuilding retrievers from source data would duplicate indexing and could alter embedding lifecycle or ranking; rejected.

### Collection flow and ordering

An internal `collectRetrievalContext(sources, query, limit)` accepts the same source registration sequence already given to a gateway, but is not called by `SmartAIGateway.ask()`:

```text
registered sources
  -> resolve context-capable adapters, preserving registration order
  -> validate limit; return empty immediately for zero
  -> initialize every participating adapter concurrently
       any rejection -> reject collection, return no package
  -> call adapter.searchMany(query, limit) concurrently
       fulfilled result sets -> normalize each through its source adapter
       rejected searches -> record value-free source diagnostic
  -> stable global merge by confidence desc, sourceIndex asc, sourceRank asc
  -> truncate to limit; assign contextRank 1..n; freeze package and diagnostics
```

Validate the finite non-negative integer limit before adapter lookup, initialization, or embedding. Limit zero returns an empty immutable context with zero counts and no source work. For a positive limit, call each source's existing `searchMany(query, limit)`; this is sufficient for a global top-k because a result below a source's own top-k cannot enter the global top-k under the built-in monotonic score-to-confidence transform. Do not fetch extra candidates, re-rank inside a source, or change local ordering.

Merge by descending `confidence`, then ascending `sourceIndex`, then ascending original `sourceRank`. The current built-in retrievers transform the same cosine score monotonically, so confidence preserves their order; retain the score separately for diagnostics and later consumers. Multiple instances with the same `getName()` remain distinct through `sourceIndex`. Do not collapse identical answers, document ids, or chunks; repeated evidence is preserved as separate matches.

`successfulSourceCount` counts fulfilled `searchMany()` calls, including those returning no matches. `failedSourceCount` counts rejected search calls. `contributingSourceCount` counts distinct source indices represented in the final, truncated match list. `sourceCoverage` is `contributingSourceCount / participatingSourceCount`, or zero when no adapters participate. `evidenceCharacterCount` sums Unicode code points in retained evidence (`Array.from(evidence).length`); it excludes query text, metadata, and discarded candidates. Search failure diagnostics contain only source name, registration index, and a stable code; do not serialize error messages or values. Initialization failure follows current gateway initialization behavior and rejects without a package because sources are initialized before searches.

### Gateway API and compatibility boundary

Expose `SmartAIGateway.retrieveContext(query, limit)` as the supported consumer entry point. It delegates to the internal collector with the gateway's registered sources; limit validation and source initialization remain governed by the collector. Do not wire context into `SmartAIGateway.ask()`. Keep Router's current best-confidence/single-result behavior and partial search failure handling unchanged. Integration tests exercise `retrieveContext()` with FAQ, JSON, and Markdown adapters, then independently assert `ask()` still returns the same single winning answer, source, confidence, metrics, and response fields for the same sources.

### Package and privacy boundary

Export only the readonly result types (`RetrievalContext`, `ContextMatch`, `ContextDiagnostics`, `ContextEvidence`, and `ContextSourceFailure`) and the gateway method. Keep adapter types, registry functions, and collector functions internal. The returned context contains answer evidence and opaque metadata in memory for the call; it does not define a citation format, add persistence, or log/query diagnostic data. Applications are responsible for handling context evidence and metadata according to their sensitivity.

## Risks / Trade-offs

- [Private adapter registration can be missed by a future source] -> Make adapter registration a required part of its context-capability integration and test the public source API remains independent.
- [Source names can repeat] -> Carry source registration index as the stable per-call identity and tie-break field.
- [Top-k per source may be expensive when many sources participate] -> Request only the global limit from each existing retriever; avoid over-fetching and vector duplication.
- [Evidence can contain sensitive answers or metadata] -> Keep collection in-memory, failure diagnostics value-free, and context outside `ask()` responses or SDK logs; document that applications control their handling of the public result.
- [Initialization rejection prevents otherwise usable sources from contributing] -> Match existing gateway initialization semantics; only search-time failures are partial in this capability.
- [Different future sources might use non-monotonic confidence transforms] -> Require adapters to preserve current retriever score/confidence/rank and make global confidence ordering explicit; add a separate design if a future score domain breaks this assumption.

## Migration Plan

1. Add context types, registry, and collector while keeping adapters and collector internal.
2. Register FAQ, JSON, and Markdown adapters next to their source implementation and test exact evidence/provenance mapping.
3. Add the public gateway method and result types, then add deterministic top-k, multi-source, failure, diagnostics, gateway-compatibility, and API stability tests; run the full suite and public ESM/CJS declaration checks.

There is no persisted state migration. Roll back by removing the public method and types along with the internal context module, adapter registrations, and tests; source indexing, semantic retriever behavior, and `ask()` responses remain intact.

## Open Questions

None. The collector and source adapters remain internal, and the lack of a public source-metadata option is handled by empty immutable metadata for the current built-in sources.