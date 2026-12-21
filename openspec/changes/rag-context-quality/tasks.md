# Tasks

## 1. Configuration and Validation

- [x] 1.1 Add optional `RetrievalContextOptions` with `topK` and `minConfidence` to the public gateway options and verify package declarations expose the fields.
- [x] 1.2 Validate `retrievalContext.topK` as a finite positive integer and verify invalid values throw before source initialization.
- [x] 1.3 Validate `retrievalContext.minConfidence` as a finite number in `[0,1]` and verify NaN, infinities, strings, null, and out-of-range values throw before retrieval.
- [x] 1.4 Add gateway defaults for `topK` and omitted filtering and verify omitted configuration preserves existing behavior.

## 2. Context Filtering

- [x] 2.1 Implement a source-agnostic filter that retains `match.confidence >= minConfidence` and verify boundary equality is inclusive.
- [x] 2.2 Preserve match order and all existing provenance, source identity, document/chunk identity, sourceRank, score, confidence, and duplicate evidence fields when filtering; reassign retained contextRank consecutively and verify focused unit tests.
- [x] 2.3 Implement direct empty-filtered context behavior and verify no matches or provider work are produced.
- [x] 2.4 Keep `threshold` independent from filtering and verify local routing and escalation tests remain unchanged.

## 3. Top-K Behavior

- [x] 3.1 Add optional retrieval-context top-K defaults to direct `retrieveContext(query, limit?)` and verify explicit limits override the default.
- [x] 3.2 Implement retrieve-candidates-then-filter semantics and verify no source re-ranking or second retrieval occurs, because the top-K collector already globally ranks by descending confidence.
- [x] 3.3 Verify a positive top-K can return fewer qualifying matches, that retained contextRank values are reassigned consecutively starting from 1, and that original sourceRank and provenance identifiers remain unchanged.
- [x] 3.4 Verify equal-confidence and duplicate evidence remain in existing deterministic order after filtering.

## 4. Multi-Source Compatibility

- [x] 4.1 Verify filtering applies identically to FAQ, JSON, and Markdown matches using existing context contracts.
- [x] 4.2 Add future/custom context-source filtering coverage and verify no source-specific branch or confidence transform is introduced.
- [x] 4.3 Verify source search failures, successful partial results, all-failed searches, and initialization failures preserve existing behavior around filtering.

## 5. Provider Generation Integration

- [x] 5.1 Integrate filtered context into generation evidence selection and verify no filtered-out match reaches provider requests or evidence references.
- [x] 5.2 Verify evidence remains in deterministic consecutive context-rank order and provider requests preserve provenance fields and consistent evidence references.
- [x] 5.3 Verify empty filtered evidence prevents every provider attempt, records generation as `not_attempted`, is not classified as provider failure, and retains existing escalation metadata and metrics semantics.
- [x] 5.4 Verify local-provider failure and remote fallback remain unchanged and receive the same retained evidence.

## 6. Diagnostics

- [x] 6.1 Add optional additive candidate, retained, and filtered match count fields to `ContextDiagnostics`; verify SDK-generated contexts always populate them and default omitted-filter values preserve existing diagnostics.
- [x] 6.2 Recalculate retained contributing-source count, match count, evidence character count, and source coverage after filtering.
- [x] 6.3 Verify diagnostics remain immutable and contain no query text, evidence, payload, or provider/error values.

## 7. Retrieval-Quality Evaluation

- [x] 7.1 Create a deterministic 30-50 query evaluation dataset with exact FAQ, paraphrased FAQ, JSON, Markdown, multi-source, ambiguous, unrelated, and no-relevant-knowledge cases.
- [x] 7.2 Record expected relevant document identifiers for every dataset query and verify the dataset is repeatable with fake embeddings.
- [x] 7.3 Add a test or script to measure Precision@K, Recall@K, Top-1 accuracy, irrelevant context match count, and context reduction after filtering.
- [x] 7.4 Do not record or claim benchmark guarantees for a particular threshold; verify evaluation output reports only measured values and configuration used.
- [x] 7.5 Keep real-model evaluation separate and reproducible if added as an optional acceptance test.

## 8. Regression Tests

- [x] 8.1 Add filtering unit tests for omitted configuration, 0, 1, equality, fewer-than-top-K, empty context, duplicates, and equal-confidence matches.
- [x] 8.2 Add gateway tests proving answer acceptance, retrieval-only behavior, execution modes, metrics, and fallback remain unchanged.
- [x] 8.3 Add generation tests proving providers receive only qualifying evidence and no provider is called for empty filtered evidence; verify `not_attempted`, no provider-failure classification, unchanged metrics, and consecutive contextRank/provider evidence ordering.
- [x] 8.4 Run the complete Vitest suite and verify existing retrieval, gateway, source, provider, and metrics tests remain green.

## 9. ESM/CJS Package Validation

- [x] 9.1 Build ESM, CJS, and declarations and verify the additive public types compile for consumers.
- [x] 9.2 Run existing package-consumer checks and add coverage for optional retrieval-context configuration in ESM and CJS usage.
- [x] 9.3 Verify no collector, filter, or adapter implementation API leaks through package exports.

## 10. OpenSpec Strict Validation

- [x] 10.1 Run `openspec validate rag-context-quality --strict` and verify the change passes with no errors.
- [x] 10.2 Resolve any spec, scenario, or artifact dependency validation errors without modifying completed changes or implementation source.
