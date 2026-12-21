# Spec Delta

## Purpose

Defines configurable confidence filtering for retrieval-context evidence used by generation, while preserving existing retrieval ranking and answer routing.

## ADDED Requirements

### Requirement: Retrieval context relevance filtering is configurable

The SDK MUST accept an optional `retrievalContext` configuration on `SmartAIGatewayOptions`. The configuration MUST be independently configurable from the existing answer acceptance `threshold`. When `retrievalContext.minConfidence` is omitted, the SDK MUST preserve unfiltered retrieval-context behavior.

#### Scenario: Configure a context relevance threshold
- **GIVEN** a gateway is constructed with `retrievalContext: { topK: 5, minConfidence: 0.70 }`
- **WHEN** context is collected and generation evidence is selected
- **THEN** only matches with `confidence >= 0.70` are retained

#### Scenario: Omit context filtering
- **GIVEN** a gateway is constructed without `retrievalContext` or without `retrievalContext.minConfidence`
- **WHEN** context is collected
- **THEN** existing candidate ordering and top-k behavior are preserved with no relevance filtering

#### Scenario: Keep answer acceptance independent
- **GIVEN** a gateway has `threshold: 0.75` and `retrievalContext.minConfidence: 0.70`
- **WHEN** a best local result has confidence 0.72
- **THEN** the gateway escalates according to the answer acceptance threshold and does not change that decision due to context filtering

### Requirement: Confidence filtering is inclusive and source agnostic

The SDK MUST retain a match when `match.confidence >= minConfidence`. Filtering MUST compare the existing confidence value directly, without recomputing cosine similarity or transforming source confidence. It MUST apply uniformly to FAQ, JSON, Markdown, and future context-source matches.

#### Scenario: Accept equality at the boundary
- **GIVEN** a retained candidate has confidence exactly equal to `minConfidence`
- **WHEN** filtering is evaluated
- **THEN** the candidate is retained

#### Scenario: Filter a lower-confidence match
- **GIVEN** candidates have confidences 0.876, 0.585, and 0.560 and `minConfidence` is 0.70
- **WHEN** filtering completes
- **THEN** only the 0.876 match is retained

#### Scenario: Apply one rule across sources
- **GIVEN** FAQ, JSON, and Markdown candidates have the same confidence value
- **WHEN** filtering is evaluated
- **THEN** every candidate is retained or rejected solely by the inclusive confidence comparison

### Requirement: Context filtering configuration is validated

`retrievalContext.topK`, when provided, MUST be a finite positive integer. `retrievalContext.minConfidence`, when provided, MUST be a finite number from 0 through 1. Invalid configuration, including NaN, infinities, strings, null when explicitly supplied, negative values, and values above 1, MUST throw predictably before source initialization or generation begins.

#### Scenario: Reject invalid min-confidence values
- **GIVEN** `minConfidence` is below 0, above 1, `NaN`, positive or negative infinity, a string, or explicit null
- **WHEN** the gateway is constructed
- **THEN** construction throws `RangeError` or `TypeError` before retrieval or generation begins

#### Scenario: Reject invalid top-K values
- **GIVEN** `topK` is zero, fractional, negative, `NaN`, infinite, a string, or explicit null
- **WHEN** the gateway is constructed
- **THEN** construction throws `RangeError` or `TypeError` before retrieval or generation begins

#### Scenario: Accept boundary values
- **GIVEN** `minConfidence` is 0 or 1
- **WHEN** the gateway is constructed
- **THEN** 0 retains all candidates and 1 retains only matches with confidence exactly 1

### Requirement: Filtering preserves deterministic context and provenance

The SDK MUST filter the already globally ranked candidate list without changing candidate order, source identity, document identity, chunk identity, source-local rank, raw score, or confidence for retained matches. After filtering, the SDK MUST reassign `contextRank` consecutively from 1 in returned filtered context order. It MUST NOT deduplicate evidence.

#### Scenario: Preserve retained evidence metadata
- **GIVEN** ranked candidates include source, document, chunk, score, confidence, and rank metadata
- **WHEN** a subset is retained
- **THEN** every retained `ContextMatch` keeps source identity, document and chunk identity, source-local rank, score, confidence, and relative order, and receives a consecutive one-based context rank

#### Scenario: Keep provider evidence references consistent
- **GIVEN** candidates at original context ranks 2 and 5 are retained and reassigned to context ranks 1 and 2
- **WHEN** provider evidence is packaged
- **THEN** provider evidence references use the retained provenance and corresponding consecutive context ranks

#### Scenario: Preserve source and equal-confidence ordering
- **GIVEN** equal-confidence matches from one or multiple sources exist
- **WHEN** filtering retains a subset
- **THEN** the existing source-index and source-rank tie-break order remains unchanged

#### Scenario: Preserve repeated evidence
- **GIVEN** duplicate evidence or repeated document/chunk identities survive filtering
- **WHEN** the filtered context is returned or packaged
- **THEN** each retained result remains separate

### Requirement: Top-K filtering uses a bounded candidate pool

The SDK SHOULD retrieve at most `topK` candidate matches per the existing context collector semantics, globally merge those candidates, and filter the resulting candidates. The system MAY return fewer than `topK`; it MUST NOT perform a second retrieval or re-rank retained matches. If `retrievalContext.topK` is omitted, existing retrieval context behavior MUST remain in effect.

#### Scenario: Return fewer qualifying matches than top-K
- **GIVEN** `topK` is 5 and only 2 candidates meet `minConfidence`
- **WHEN** context filtering completes
- **THEN** the returned context contains 2 matches and provider evidence contains 2 entries

#### Scenario: Apply top-K after deterministic retrieval
- **GIVEN** three sources produce ranked candidates and `topK` is 3
- **WHEN** context is collected and filtered
- **THEN** no more than 3 candidates enter filtering and no matches are re-ranked after filtering

#### Scenario: Keep top-K confidence ordering unchanged
- **GIVEN** the collector has globally ranked candidates by descending confidence
- **WHEN** filtering removes lower-confidence matches inside the top-K list
- **THEN** filtering does not independently reduce the highest-confidence qualifying match already inside top-K, and no candidate outside top-K is considered

### Requirement: Empty filtered context prevents generation

When relevance filtering removes all matches, provider generation MUST NOT occur and the gateway MUST preserve its existing escalation outcome. Direct context retrieval MUST return an immutable context with no matches.

#### Scenario: Filter all matches from direct context retrieval
- **GIVEN** candidates exist but none meet `minConfidence`
- **WHEN** an application calls `retrieveContext`
- **THEN** the result contains no matches and retained diagnostics report zero retained matches

#### Scenario: Prevent generation from empty filtered evidence
- **GIVEN** provider generation is opted in and filtering removes every match
- **WHEN** `ask()` escalates
- **THEN** no provider is called, generation is recorded as `not_attempted`, no provider-failure outcome is recorded, and the existing escalation result is returned

#### Scenario: Preserve metrics for empty filtered evidence
- **GIVEN** filtering removes every match after a threshold escalation
- **WHEN** `ask()` completes
- **THEN** existing escalation metrics semantics are preserved and the result does not increment provider-attempt or provider-failure metrics

### Requirement: Provider generation receives only retained evidence

For provider generation, the SDK MUST package only filtered `ContextMatch` entries. Filtered-out evidence MUST not appear in provider evidence arrays or evidence references. Existing provider fallback behavior, eligible-provider selection, execution settings, timeouts, and provider-specific adapters MUST remain unchanged.

#### Scenario: Package filtered evidence for a provider
- **GIVEN** some matches meet `minConfidence` and some do not
- **WHEN** a provider request is created
- **THEN** evidence contains only qualifying matches in deterministic context-rank order

#### Scenario: Preserve provider fallback with retained evidence
- **GIVEN** a qualified evidence list exists and a local provider fails
- **WHEN** execution proceeds in hybrid mode
- **THEN** fallback behavior remains unchanged and the remote provider receives the same filtered evidence list

### Requirement: Retrieval-only routing is unaffected

Context relevance filtering MUST NOT alter `Router` selection, existing answer acceptance `threshold`, local answer selection, escalation decisions, or metrics when execution mode is retrieval-only.

#### Scenario: Return a high-confidence local answer
- **GIVEN** retrieval-only mode and the best local result meets `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns the existing local answer and does not apply context filtering to the routing decision

#### Scenario: Preserve below-threshold escalation
- **GIVEN** retrieval-only mode and the best local result is below `threshold`
- **WHEN** `ask()` is called
- **THEN** the gateway returns the existing escalation decision regardless of `retrievalContext.minConfidence`

### Requirement: Filtering diagnostics are additive

The SDK MUST extend retrieval context diagnostics with optional public fields `candidateMatchCount`, `retainedMatchCount`, and `filteredMatchCount` for TypeScript consumer compatibility. SDK-generated diagnostics MUST always populate all three fields. The fields MUST remain additive, so existing consumers that read current `ContextDiagnostics` properties continue to compile and receive unchanged existing values.

#### Scenario: Report filtered context counts
- **GIVEN** five candidate matches enter filtering and two meet `minConfidence`
- **WHEN** the context is returned
- **THEN** candidate match count is 5, retained match count is 2, filtered match count is 3, and retained evidence size describes only the two matches

#### Scenario: Preserve default diagnostic counts
- **GIVEN** no relevance threshold is configured
- **WHEN** context is returned
- **THEN** candidate and retained match counts describe the existing result set, filtered match count is zero, and all existing diagnostics values are unchanged

#### Scenario: Support externally constructed compatible diagnostics
- **GIVEN** a consumer constructs or consumes a `ContextDiagnostics` value from an SDK version that omits the additive fields
- **WHEN** the TypeScript application type-checks
- **THEN** the new fields are optional and do not break source compatibility

#### Scenario: Exclude sensitive values from diagnostics
- **GIVEN** filtering occurs alongside a source search failure
- **WHEN** diagnostics are serialized
- **THEN** they contain counts and stable source identity/failure code only, with no query or evidence content

### Requirement: Filtering recomputes retained context diagnostics

The SDK MUST recompute retained contributing-source count, retained match count, retained evidence-character count, and source coverage after filtering. It MUST preserve existing source and failure counts and MUST NOT include query text, evidence text, payloads, or error messages in diagnostics.

#### Scenario: Recompute diagnostics after filtering
- **GIVEN** two of five candidates are retained from two contributing sources
- **WHEN** diagnostics are returned
- **THEN** retained match count, contributing-source count, evidence-character count, and source coverage describe the retained context only

#### Scenario: Preserve source failure counts
- **GIVEN** filtering follows one successful source and one failed source search
- **WHEN** diagnostics are returned
- **THEN** existing successful, failed, and search-failure values remain intact and filtering counts describe retained candidates only

### Requirement: Source failures remain isolated

A failed source search MUST not prevent filtering of successful candidates. Initialization failures MUST continue to reject context collection before a package or generation request is created. Search-failure diagnostics MUST remain value-free and MUST NOT contain query or document evidence.

#### Scenario: Filter partial successful results
- **GIVEN** one source search fails and another returns candidates
- **WHEN** filtering completes
- **THEN** successful candidates are filtered normally and failed-source diagnostics remain unchanged

#### Scenario: Reject initialization failure before filtering
- **GIVEN** a participating source rejects initialization
- **WHEN** context collection begins
- **THEN** collection rejects and no filtering or provider generation occurs
