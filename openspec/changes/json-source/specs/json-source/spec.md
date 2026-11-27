# JSON Source Specification

## Purpose

Define semantic knowledge retrieval over caller-supplied JSON records using configurable object paths and the existing gateway result contract.

## ADDED Requirements

### Requirement: JSON source exposes an additive public contract
The SDK MUST export `JsonSource`, `JsonSourceOptions`, `JsonRecord`, `JsonValue`, and `JsonSourceDiagnostic` from its package root. `JsonSourceOptions` MUST accept `records`, `searchableFields`, `answerField`, optional `embeddingService`, `invalidRecordPolicy`, and `retainRecord`. `JsonSource` MUST implement `KnowledgeSource` and report `JsonSource` as its name. Records MUST be in-memory JSON objects; loading files or remote data is outside this contract.

#### Scenario: Construct from the package root
- **GIVEN** an application imports the source and its configuration types from the package root
- **WHEN** it supplies records, searchable field names, an answer field name, and optionally an embedding service
- **THEN** it can register the source with the existing gateway without changing existing exports or gateway configuration

#### Scenario: Default embedding service
- **GIVEN** an application omits `embeddingService`
- **WHEN** the source requires an embedding
- **THEN** it uses the SDK's existing default browser embedding service

### Requirement: JSON source validates field configuration
The source MUST reject invalid configuration synchronously at construction with `TypeError`, before requesting embeddings, regardless of record policy. `searchableFields` MUST contain at least one valid path and no duplicate parsed paths; `answerField` MUST be a valid path. `invalidRecordPolicy` MUST be `error` or `skip` when supplied, and `retainRecord` MUST be boolean when supplied.

#### Scenario: Reject invalid field configuration
- **GIVEN** an empty or malformed path, a duplicate searchable path, an empty searchable field list, or an invalid policy or retention option
- **WHEN** the source is constructed
- **THEN** it throws `TypeError` before requesting any embedding

### Requirement: Field paths resolve nested object properties
Both field options MUST support dot-separated object-key segments. A backslash MUST escape a literal dot or backslash; empty segments, other escape sequences, and trailing backslashes MUST be rejected. Resolution MUST consider own properties only. `*` is a literal key, not a wildcard; an array encountered before the leaf makes the record invalid.

#### Scenario: Resolve nested and literal dotted keys
- **GIVEN** a record contains `product.name` as nested keys and a separate top-level key named `product.name`
- **WHEN** paths `product.name` and `product\.name` are resolved
- **THEN** they select the nested value and literal dotted key respectively

#### Scenario: Missing, primitive, and inherited intermediate values
- **GIVEN** an intermediate property is absent, null, a non-array scalar, or inherited
- **WHEN** a configured path is resolved through it
- **THEN** the path is treated as missing and no prototype property is traversed

#### Scenario: Array traversal is invalid
- **GIVEN** a configured path would traverse an array
- **WHEN** its record is validated
- **THEN** the record is invalid rather than traversing indices or expanding values

### Requirement: JSON source validates record fields
Each record MUST resolve `answerField` to a non-whitespace string and have at least one usable configured searchable value. Searchable values MAY be strings, finite numbers, booleans, null, or absent; arrays and objects at a searchable leaf MUST make the record invalid. Null, absent, and whitespace-only strings are not usable. Empty `records` is valid.

#### Scenario: Reject an unusable record
- **GIVEN** a record has a missing, non-string, or whitespace-only answer, has no usable searchable value, or has an array or object in a configured searchable field
- **WHEN** the source is constructed with the default policy
- **THEN** it throws `TypeError` instead of silently indexing or skipping the record

### Requirement: JSON records contain valid JSON values
Each record MUST be a JSON object containing only JSON values, with finite numbers and no cycles. Invalid values anywhere in a record MUST make it invalid before any embedding is requested.

#### Scenario: Reject non-JSON values
- **GIVEN** a record contains a non-finite number, undefined, a function, a non-JSON object, or a cycle
- **WHEN** the source is constructed with the default policy
- **THEN** it throws `TypeError` before requesting any embedding

### Requirement: Invalid record policy is explicit and observable
The default `invalidRecordPolicy` MUST be `error`, rejecting invalid records synchronously with `TypeError`. With `skip`, the source MUST exclude invalid records before indexing and make one value-free diagnostic per rejected record available immediately through `getDiagnostics()`. Diagnostics MUST contain the original zero-based `recordIndex` and `code`, and MAY contain a configured `path`. Codes MUST be `invalid_json`, `invalid_answer`, or `invalid_searchable_field`.

#### Scenario: Skip invalid records
- **GIVEN** `invalidRecordPolicy` is `skip` and valid records surround an invalid record
- **WHEN** the source is constructed and searched
- **THEN** only valid records are indexed in their original relative order and the diagnostic identifies the rejected original index

#### Scenario: Every record is invalid
- **GIVEN** `invalidRecordPolicy` is `skip` and every input record is invalid
- **WHEN** the source is initialized or searched
- **THEN** it behaves as an empty source without embedding requests and exposes diagnostics for every rejected record

#### Scenario: Diagnostics are stable snapshots
- **GIVEN** a source has been constructed with or without rejected records
- **WHEN** diagnostics are read repeatedly before or after initialization
- **THEN** they remain ordered by original index, cannot be mutated to change source state, and contain no record values

#### Scenario: Multiple validation errors in one record
- **GIVEN** a record has multiple validation errors
- **WHEN** it is rejected in skip mode
- **THEN** its single diagnostic uses `invalid_json` before `invalid_answer` before `invalid_searchable_field`; for field errors it identifies the first failing configured path

### Requirement: JSON records produce deterministic searchable documents
Each accepted record MUST produce exactly one searchable document in registration order. Each usable field MUST contribute its configured path, `: `, and its original string value or standard JavaScript string representation for a finite number or boolean. Entries MUST be joined by a single newline in configured field order; missing, null, and whitespace-only string fields MUST be omitted.

#### Scenario: Project mixed fields
- **GIVEN** fields `title`, `count`, and `enabled` contain `Billing`, `3`, and `false`, respectively
- **WHEN** those fields are configured in that order
- **THEN** the document text is `title: Billing\ncount: 3\nenabled: false`

#### Scenario: Omit unavailable fields
- **GIVEN** a record has a missing field, a null field, a whitespace-only field, and a usable configured field
- **WHEN** it is projected
- **THEN** only the usable field appears in the searchable document

### Requirement: JSON source snapshots its input
The source MUST snapshot projected text and answers at construction so subsequent caller mutations do not alter the index or results. When `retainRecord` is `true`, it MUST also retain an independent immutable snapshot of each accepted complete record internally with its retrieval document and result. The default MUST be `false`.

#### Scenario: Caller changes input after construction
- **GIVEN** a source was constructed from valid records and field names
- **WHEN** the caller later mutates the records or configuration arrays
- **THEN** the source continues to use the original projected text, answers, and record order

#### Scenario: Retain a complete record only when requested
- **GIVEN** a source is constructed with `retainRecord: true`
- **WHEN** an accepted record is matched after the caller mutates its input
- **THEN** the internal retrieval result retains its original complete record snapshot, while the public knowledge result exposes only the answer and confidence

#### Scenario: Default record minimization
- **GIVEN** `retainRecord` is omitted or false
- **WHEN** a record is indexed
- **THEN** the complete record is not retained with its retrieval document

### Requirement: JSON search delegates to shared semantic retrieval
The source MUST use the existing semantic retriever for indexing, embedding validation, similarity ranking, confidence transformation, and best-match selection; it MUST NOT introduce or bypass it with a parallel retrieval system. The source MUST map the best match to `{ answer, confidence }`, preserving the configured answer string exactly and using the retriever's confidence. Equal scores MUST select the first registered record.

#### Scenario: Retrieve a structured record
- **GIVEN** a catalog or incident record has searchable fields relevant to a query and a configured answer
- **WHEN** the source searches that query
- **THEN** it returns the best record's answer unchanged and the shared retriever's normalized confidence

#### Scenario: Equal scores
- **GIVEN** two records have equal similarity for a query
- **WHEN** the source searches
- **THEN** it returns the first registered record's answer

#### Scenario: Empty collection
- **GIVEN** the source has no records
- **WHEN** it initializes or searches
- **THEN** search returns `null` and no document or query embedding is requested

### Requirement: JSON indexing follows the shared lifecycle
The source MUST support explicit and search-triggered initialization, share concurrent initialization, atomically install its index, and permit retry after failed initialization. Embedding and vector-validation failures MUST propagate from direct source calls without returning a partial match or changing gateway error handling.

#### Scenario: Search without explicit initialization
- **GIVEN** a non-empty source has not been initialized
- **WHEN** it is searched
- **THEN** its records are indexed before the query is embedded and ranked

#### Scenario: Concurrent initialization and retry
- **GIVEN** concurrent callers initialize a source and one document embedding fails
- **WHEN** initialization completes
- **THEN** all callers observe failure, no partial index is used, and a later call can retry successfully

#### Scenario: Invalid query embedding
- **GIVEN** an initialized source receives a non-finite or dimensionally incompatible query embedding
- **WHEN** it searches directly
- **THEN** the search rejects with `RangeError` and the initialized index remains usable for a later valid query

### Requirement: Record identity remains internal and gateway behavior is unchanged
The source MUST retain a deterministic source-local record identity based on registration order with its indexed document and retrieval result. It MUST NOT add record data, identity, scores, or metadata to `KnowledgeResult` or gateway responses. Existing gateway source selection, confidence thresholds, escalation, failure isolation, and metrics MUST apply unchanged.

#### Scenario: Gateway selects a JSON answer
- **GIVEN** a registered JSON source provides the highest-confidence result at or above the gateway threshold
- **WHEN** the gateway answers
- **THEN** it returns the existing local response shape with `JsonSource` as the matched source

#### Scenario: Gateway escalates or isolates a source failure
- **GIVEN** JSON results are below threshold or the source fails during search
- **WHEN** the gateway answers
- **THEN** existing threshold, escalation, and source-failure handling remain unchanged