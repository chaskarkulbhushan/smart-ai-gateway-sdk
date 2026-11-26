# semantic-retrieval Specification

## Purpose

Defines reusable local semantic retrieval behavior shared by knowledge sources, including document indexing, deterministic ranking, score and confidence semantics, and retention of provenance metadata.

## Requirements

### Requirement: Semantic documents are indexed locally
The SDK MUST create searchable representations for registered documents using the configured embedding service and retain their identity, payload, and metadata with the index.

#### Scenario: Initialize documents
- **GIVEN** a source provides searchable documents
- **WHEN** the source initializes its retrieval index
- **THEN** each document's searchable text is embedded and its payload and metadata remain associated with the indexed document

#### Scenario: Initialize concurrently
- **GIVEN** multiple callers initialize the same uninitialized source concurrently
- **WHEN** initialization is requested more than once before it completes
- **THEN** the callers share one initialization and each document is embedded once in that run

#### Scenario: Initialize an empty collection
- **GIVEN** a source provides no searchable documents
- **WHEN** its retrieval index initializes or is searched
- **THEN** no document or query embeddings are requested and search returns no result

#### Scenario: Search before initialization
- **GIVEN** a non-empty source has not been explicitly initialized
- **WHEN** the source is searched
- **THEN** the source initializes its documents before embedding and ranking the query

### Requirement: Index initialization is atomic and retryable
The SDK MUST install no partial index after any document embedding fails and MUST allow a later initialization attempt to retry from the uninitialized state.

#### Scenario: Failed document embedding
- **GIVEN** one document embedding rejects or returns an invalid embedding
- **WHEN** initialization is evaluated
- **THEN** initialization rejects, no completed index is installed, and concurrent callers reject for that run

#### Scenario: Retry failed initialization
- **GIVEN** a prior initialization rejected
- **WHEN** initialization is requested again after the embedding failure is resolved
- **THEN** the source retries index construction and can become initialized

### Requirement: Semantic ranking separates score from confidence
The SDK MUST represent raw cosine similarity as score, transform it to confidence with `(score + 1) / 2`, and return the matched document with a one-based rank.

#### Scenario: Retrieve the best match
- **GIVEN** an indexed collection and a query embedding
- **WHEN** the query is ranked against the collection
- **THEN** the highest-scoring document is returned with its raw score, normalized confidence, and rank of 1

#### Scenario: Preserve FAQ confidence semantics
- **GIVEN** an FAQ document and query with cosine similarity `s`
- **WHEN** the FAQ result is returned
- **THEN** its confidence remains `(s + 1) / 2` and is in the range from 0 to 1

#### Scenario: Zero-magnitude vector
- **GIVEN** a finite query vector or document vector has zero magnitude
- **WHEN** cosine similarity is evaluated
- **THEN** the raw score is 0 and the transformed confidence is 0.5

### Requirement: Embeddings are finite and dimensionally compatible
The SDK MUST reject non-finite embedding values and mismatched vector lengths with `RangeError`, while accepting finite zero-magnitude vectors.

#### Scenario: Reject a non-finite embedding
- **GIVEN** a document or query embedding contains `NaN` or an infinite value
- **WHEN** retrieval attempts to validate or rank that embedding
- **THEN** the operation rejects with `RangeError` and does not install or return a result from the invalid vector

#### Scenario: Reject a dimension mismatch
- **GIVEN** a query vector and indexed document vectors have different lengths, or indexed documents do not share one dimension
- **WHEN** retrieval attempts to initialize or rank
- **THEN** the operation rejects with `RangeError`

### Requirement: Top-k retrieval is deterministic
The SDK MUST return requested results in descending score order and use original document order to break equal-score ties.

#### Scenario: Return multiple ranked matches
- **GIVEN** more than one document has a similarity result
- **WHEN** a caller requests a limit of `k`
- **THEN** at most `k` results are returned in deterministic rank order

#### Scenario: Limit is zero
- **GIVEN** any collection state
- **WHEN** a caller requests zero results
- **THEN** the SDK returns an empty result list without initializing, embedding the query, or ranking documents

#### Scenario: Limit exceeds collection size
- **GIVEN** an indexed collection with fewer documents than the requested limit
- **WHEN** retrieval completes
- **THEN** every document is returned once in deterministic rank order

#### Scenario: Limit is invalid
- **GIVEN** the requested limit is negative, non-integer, `NaN`, or infinite
- **WHEN** top-k retrieval is requested
- **THEN** the operation throws `RangeError` before initialization or query embedding

### Requirement: Retrieval metadata is retained
The SDK MUST retain document metadata with retrieval results so source attribution, document references, and citations can be supported by future workflows.

#### Scenario: Retrieve a document with provenance metadata
- **GIVEN** an indexed document contains source or reference metadata
- **WHEN** that document is returned as a retrieval result
- **THEN** the result preserves the document metadata without requiring the gateway response to expose it

### Requirement: FAQ retrieval remains compatible
The SDK MUST preserve existing FAQSource public behavior, confidence values, result selection, and gateway routing behavior while using shared retrieval behavior.

#### Scenario: Existing FAQ query
- **GIVEN** an FAQ collection with the same embeddings and query as before the refactor
- **WHEN** FAQSource searches the query
- **THEN** it returns the same answer and confidence as the existing implementation

#### Scenario: Equal FAQ scores
- **GIVEN** two FAQ entries have equal cosine similarity
- **WHEN** FAQSource searches the query
- **THEN** the first registered FAQ remains the selected result
