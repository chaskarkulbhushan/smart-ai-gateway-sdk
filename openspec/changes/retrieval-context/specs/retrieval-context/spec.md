# Spec Delta

## Purpose

Defines a supported API for retrieving ranked evidence and provenance from multiple local semantic sources, without generating answers or changing public gateway responses.

## ADDED Requirements

### Requirement: Retrieval contexts normalize ranked evidence
The SDK MUST create an immutable `RetrievalContext` containing ordered `ContextMatch` entries and summary diagnostics. Applications MUST be able to request this context through `SmartAIGateway.retrieveContext(query, limit)` and consume its readonly types from the package root. The SDK MUST NOT include retrieval context in `SmartAIGateway.ask()` responses.

#### Scenario: Create a context package
- **GIVEN** one or more context-capable semantic sources are registered in a deterministic order
- **WHEN** an application calls `retrieveContext` for a query and a positive top-k limit
- **THEN** the result contains the query, at most the requested number of normalized matches, and context summary data

#### Scenario: Consume retrieval context through the public API
- **GIVEN** an application imports the SDK package root
- **WHEN** it calls `retrieveContext` and inspects the result
- **THEN** it can use the exported readonly context, match, diagnostics, evidence, and failure types without importing the collector or source adapters

#### Scenario: Keep context out of ask responses
- **GIVEN** an application calls `SmartAIGateway.ask()`
- **WHEN** retrieval context is available from the registered sources
- **THEN** the gateway returns the existing single-result response without context fields

### Requirement: Context collection delegates retrieval to source retrievers
The SDK MUST obtain candidate matches from the existing `SemanticRetriever.searchMany(query, limit)` results and MUST NOT re-embed, re-score, re-rank within a source, or create a parallel retrieval engine. Source-owned adapters MUST map result payloads to context content while the collector remains source agnostic.

#### Scenario: Collect multiple results from one source
- **GIVEN** a context-capable source has more than one indexed result
- **WHEN** a positive top-k context is requested
- **THEN** the source's existing retriever supplies its ranked results and the collector retains their score, confidence, and source-local rank unchanged

#### Scenario: Map source evidence without inspecting payload types
- **GIVEN** FAQ, JSON, Markdown, or a future source provides a context adapter
- **WHEN** its retrieval results are normalized
- **THEN** the adapter supplies the evidence text and the collector does not branch on source type or inspect source-specific payload fields

### Requirement: Top-k limits and empty results are deterministic
The SDK MUST interpret the requested limit as the maximum total match count across all participating sources. A limit MUST be a finite non-negative integer; invalid limits MUST fail before source initialization or query embedding. A zero limit MUST produce an empty context without initializing or searching sources.

#### Scenario: Return global top-k across sources
- **GIVEN** multiple sources each return up to `k` ranked matches
- **WHEN** context is collected with limit `k`
- **THEN** the package contains at most `k` matches after global ordering, even if the candidates total more than `k`

#### Scenario: Return fewer than the requested limit
- **GIVEN** sources return fewer than `k` total matches
- **WHEN** context is collected
- **THEN** every available match is included in order and the package reports the actual count

#### Scenario: Return an empty context
- **GIVEN** no source returns a match or no context-capable sources participate
- **WHEN** context is collected with a positive limit
- **THEN** collection succeeds with an empty match list and zero match/contribution counts

#### Scenario: Zero limit avoids source work
- **GIVEN** any set of context-capable sources
- **WHEN** context is collected with limit zero
- **THEN** the package contains no matches and no source is initialized or searched

#### Scenario: Reject an invalid limit
- **GIVEN** the requested limit is negative, fractional, `NaN`, or infinite
- **WHEN** context collection is requested
- **THEN** it rejects with `RangeError` before source initialization or query embedding

### Requirement: Multi-source matches have a deterministic global order
The SDK MUST merge source results by descending existing confidence. Equal-confidence matches MUST be ordered by source registration index, then by the original source-local rank. The collector MUST retain source-local order and MUST NOT alter the retriever's order within an individual source.

#### Scenario: Order different source confidences
- **GIVEN** FAQSource, MarkdownSource, and JsonSource return matches with different confidences
- **WHEN** their results are combined
- **THEN** matches are ordered from highest to lowest confidence and assigned one-based context ranks

#### Scenario: Resolve equal-confidence matches across sources
- **GIVEN** matches from different sources have equal confidence
- **WHEN** the context is ordered
- **THEN** the source registered first appears first, with each source's original rank breaking ties among its matches

#### Scenario: Preserve equal-score source ordering
- **GIVEN** one source returns equal-scoring results
- **WHEN** those results enter the context
- **THEN** their existing retriever order and source-local ranks remain unchanged

### Requirement: Context matches preserve provenance and retrieval measures
Each `ContextMatch` MUST preserve evidence text, source name and registration index, source metadata, logical document id, optional chunk id, retrieval-document id, document metadata, source-local rank, context rank, raw similarity score, and confidence. Adapters MUST supply a document id, falling back to the retrieval-document id, and an undefined chunk id when no chunk identity exists. Metadata MUST remain opaque; the collector MUST NOT expose embeddings or retriever instances.

#### Scenario: Preserve Markdown chunk provenance
- **GIVEN** a Markdown result includes document id, reference, heading metadata, score, confidence, and rank
- **WHEN** it is normalized into a context match
- **THEN** the evidence, logical document id, chunk id, retrieval-document id, source metadata, and complete document metadata are retained without rendering or rewriting the evidence

#### Scenario: Preserve JSON and FAQ metadata
- **GIVEN** a JSON or FAQ result has its existing payload and metadata shape
- **WHEN** it is normalized
- **THEN** the source adapter provides the intended evidence text, uses the retrieval-document id when no logical document id exists, uses no chunk id, and retains the original metadata with that match

#### Scenario: Keep source identity distinct
- **GIVEN** two registered source instances produce the same retrieval-document id
- **WHEN** both matches are collected
- **THEN** each match remains distinct through its source registration index and source name

### Requirement: Repeated documents and chunks are not silently deduplicated
The SDK MUST preserve every result returned by participating retrievers, including equal content or repeated document/chunk identities. The source identity and registration index MUST distinguish otherwise identical matches.

#### Scenario: Preserve repeated evidence
- **GIVEN** one or more sources return identical evidence text or repeated document/chunk identifiers
- **WHEN** the context is assembled
- **THEN** each returned result remains a separate match in deterministic order

### Requirement: Context collection handles initialization and search failures explicitly
The SDK MUST reject context collection without a partial package if any participating source fails initialization. During search, it MUST retain successful sources' results and record a value-free failure diagnostic for each failed source.

#### Scenario: Source initialization fails
- **GIVEN** a participating source rejects during initialization
- **WHEN** context collection begins
- **THEN** collection rejects and returns no partial context, matching the gateway's existing initialization failure behavior

#### Scenario: A search fails for one source
- **GIVEN** one source rejects while other sources return results
- **WHEN** context collection completes
- **THEN** successful matches are retained, the failed source is represented in diagnostics, and its error message or source data is not copied into the package

#### Scenario: All source searches fail
- **GIVEN** every participating source rejects during search
- **WHEN** context collection completes
- **THEN** an empty context package is returned with one failure diagnostic per source

### Requirement: Context summaries support diagnostics
The SDK MUST include summary counts for participating sources, successful and failed searches, contributing sources, match count, total evidence character count, and source coverage. These values MUST NOT add dashboard or metrics capabilities.

#### Scenario: Summarize retrieval coverage
- **GIVEN** some registered sources return matches, some return no matches, and some fail during search
- **WHEN** the context is assembled
- **THEN** summary counts distinguish participating, successful, failed, and contributing source instances, and source coverage is contributing sources divided by participating sources, or zero when none participate

#### Scenario: Summarize context size
- **GIVEN** the context contains evidence strings
- **WHEN** its summary is computed
- **THEN** match count equals the number of retained matches and evidence character count equals the sum of Unicode code points in their evidence strings

### Requirement: Existing gateway behavior remains compatible
Adding public retrieval-context support MUST NOT change `KnowledgeSource`, `KnowledgeResult`, `AskResult`, source indexing, `SmartAIGateway.ask()` selection, thresholds, failure isolation, or metrics. The package root may add the documented readonly context result types, but MUST NOT export adapter or collector internals.

#### Scenario: Gateway still returns its single winning answer
- **GIVEN** the same source results and registration order as before context support
- **WHEN** an application calls `SmartAIGateway.ask()`
- **THEN** it receives the existing response shape and the same winning answer, confidence, and matched source

#### Scenario: Gateway integration with context-capable sources
- **GIVEN** FAQSource, MarkdownSource, and JsonSource are registered with internal context adapters
- **WHEN** context collection and a gateway ask are both exercised
- **THEN** context can retain multiple matches while the gateway still returns only its existing single-result response