# Design

## Context

See [proposal.md](proposal.md) for motivation and the existing retrieval-context specifications for the current contract. `collectRetrievalContext()` already performs source initialization, per-source `searchMany(query, limit)`, deterministic cross-source merge, provenance normalization, and immutable diagnostics. `SmartAIGateway.ask()` independently uses `Router.search()` for answer acceptance and calls `retrieveContext(query, 5)` only for provider generation after threshold escalation.

The existing `threshold` is an answer-routing decision. This design leaves it untouched and adds relevance filtering only to evidence used for context retrieval and provider generation.

## Goals / Non-Goals

**Goals:**
- Add an optional, validated context relevance configuration.
- Filter existing `ContextMatch` values without re-embedding or re-ranking.
- Preserve source/document/chunk provenance and deterministic ordering.
- Extend existing diagnostics additively and avoid generation for empty evidence.
- Preserve default retrieval and gateway behavior.

**Non-Goals:**
- Change `SemanticRetriever`, cosine similarity, source retrievers, or source indexing.
- Change provider-specific generation implementations or fallback selection.
- Add a reranker, candidate pool API, vector store, caching, logging, dashboard, or telemetry service.

## Decisions

### Public configuration

Add optional nested configuration to `SmartAIGatewayOptions`:

```ts
interface RetrievalContextOptions {
  topK?: number;
  minConfidence?: number;
}

interface SmartAIGatewayOptions {
  threshold?: number;
  retrievalContext?: RetrievalContextOptions;
  sources: KnowledgeSource[];
  // existing fields unchanged
}
```

Defaults:
- `topK`: 5, matching `DEFAULT_GENERATION_CONTEXT_LIMIT` and existing generation behavior.
- `minConfidence`: omitted, meaning no filtering.
- `threshold`: unchanged at 0.85.

Make `retrieveContext(query, limit?)` optional on `limit` only for this feature. When omitted, it uses configured `topK`; when supplied, it overrides configured `topK` for that direct call. Existing explicit two-argument calls remain source compatible.

Validation occurs in the gateway constructor before initialization or retrieval:
- `topK` must be a finite positive integer.
- `minConfidence` must be a finite number in `[0, 1]`.
- `null` and non-number values are invalid when explicitly supplied.

This is additive and avoids introducing a separate filtering service or public collector API.

### Filtering pipeline

Use this pipeline:

```text
SmartAIGateway.retrieveContext(query, limit)
  -> validate limit/configuration at construction or direct call
  -> collectRetrievalContext(sources, query, limit)
  -> if minConfidence is omitted: return existing context unchanged
  -> otherwise retain matches whose confidence >= minConfidence
  -> recompute retained-only diagnostics and evidence size
  -> reassign contextRank consecutively from 1
  -> preserve match order, provenance, sourceRank, score, and confidence
```

Retained matches are returned as a new immutable slice with `contextRank` reassigned from 1 through the retained match count. Source identity, document identity, chunk identity, `sourceRank`, score, and confidence remain unchanged. Provider packaging already sorts by `contextRank`, so evidence and evidence references follow the filtered and renumbered order.

The filter is implemented once over `ContextMatch[]`; it has no source-type branches.

### Top-K semantics

Choose **retrieve K candidates, then filter**:

1. Existing collectors request `K` matches from each source and globally merge to at most `K`.
2. Filter the globally ranked `K` matches by `minConfidence`.
3. Return or package every qualifying match.

This approach:
- Reuses existing `searchMany(query, limit)` and no extra embedding/search pass.
- Avoids extra browser memory and provider context.
- Preserves deterministic global ordering.
- Allows fewer than `K` matches.
- Does not guarantee the highest possible recall when qualifying matches rank outside the first `K` candidates.

Filtering all sources before selecting `K` would require a second or larger bounded candidate pool and more source result processing. It is therefore rejected for this backward-compatible sprint. No ANN or candidate expansion is introduced.

### Direct retrieval and generation

`SmartAIGateway.retrieveContext()` applies filtering for applications inspecting context as well as provider generation. `ask()` uses the existing unfiltered local route independently:

```text
Router.search(question)
  -> if confidence >= threshold: return local answer
  -> else retrieve and filter context
     -> if retained evidence is empty: no provider attempt
     -> otherwise package retained evidence and run existing fallback
```

The generation package function is unchanged. It receives a context whose `matches` contain only retained evidence, so provider adapters cannot receive filtered-out evidence.

### Diagnostics

Extend `ContextDiagnostics` additively:

```ts
interface ContextDiagnostics {
  // existing fields remain unchanged
  candidateMatchCount?: number;
  retainedMatchCount?: number;
  filteredMatchCount?: number;
}
```

The fields are optional to preserve TypeScript source compatibility for external implementations or consumers that construct the existing contract. SDK-generated `RetrievalContext.diagnostics` values always populate all three fields.

Semantics:
- `candidateMatchCount`: matches before filtering.
- `retainedMatchCount`: matches after filtering; equal to existing `matchCount`.
- `filteredMatchCount`: `candidateMatchCount - retainedMatchCount`.
- `contributingSourceCount`: distinct source indices represented by retained matches.
- `evidenceCharacterCount`: Unicode code points in retained evidence only.
- `sourceCoverage`: retained contributing sources divided by participating sources, or 0.
- Existing search failure and source counts remain unchanged.

When filtering is omitted, `candidateMatchCount === retainedMatchCount`, `filteredMatchCount === 0`, and no existing diagnostics values change. Diagnostics remain immutable and contain no query text or evidence content.

### Multi-source behavior

Filtering is called after the existing global merge. This preserves the current FAQ/JSON/Markdown ordering rule: confidence descending, source index ascending, source-local rank ascending. Equal-confidence matches, duplicate evidence, and repeated document/chunk identities remain separate if retained.

Future `KnowledgeSource` implementations participate only if they already provide a context adapter. The filter checks `ContextMatch.confidence` directly and never branches on source type or metadata.

### Source failure and initialization behavior

- Source initialization failures remain collection failures; filtering and generation do not run.
- Rejected searches remain successful-match partial failures; successful matches enter filtering normally.
- All searches failing produce an empty context; filtering produces zero retained matches and no provider generation.
- Failure diagnostics remain value-free and unchanged.

## Alternatives Considered

- **Use `threshold` for both routing and context relevance:** rejected because answer acceptance and evidence quality are independent decisions.
- **Filter before top-K retrieval:** rejected because the existing retriever API cannot represent a source-all-candidates query without a larger pool and would change current behavior.
- **Use `topK` to request source-all and filter then rank:** rejected as unnecessary re-ranking and memory overhead.
- **Filter provider requests only:** rejected because direct `retrieveContext()` should expose the same selected evidence and diagnostics.
- **Deduplicate filtered evidence:** rejected because existing context semantics preserve repeated evidence and provenance.
- **Add a separate EvidenceFilter or PromptBuilder:** rejected as an unnecessary abstraction and a future prompt concern.

## Risks / Trade-offs

- [The top-K limit itself can exclude qualifying matches and bound recall] -> Mitigate with a bounded and explicit topK contract; filtering is performed after the collector has already globally ranked candidates, and no match outside K can outrank the first K by confidence. Filtering does not independently reduce the highest-confidence qualifying match already inside K.
- [Skipping direct context filtering could surprise applications] -> Use the gateway option consistently for direct retrieval and generation, and keep filtering omitted by default.
- [ContextRank gaps after filtering could confuse provider ordering] -> Reassign retained matches to consecutive one-based contextRank values and verify provider evidence and references use the returned order.
- [Invalid values may be represented by JavaScript coercion] -> Constructor validation rejects non-number values and non-finite numbers before source work.
- [Threshold and minConfidence values are both confidence numbers] -> Documentation and public names clearly distinguish answer routing from evidence selection.

## Migration Plan

1. Add optional types and constructor validation.
2. Add a source-agnostic context filter and retained-only diagnostic calculation.
3. Reuse the filter in direct retrieval and generation context collection.
4. Add unit, integration, package, and deterministic quality-evaluation tests.
5. Run the complete Vitest suite, package smoke checks, and strict OpenSpec validation.

There is no persisted-state migration. Rollback removes the optional configuration, filter call, and additive diagnostics while leaving existing collector, retriever, provider, and answer-routing behavior intact.
