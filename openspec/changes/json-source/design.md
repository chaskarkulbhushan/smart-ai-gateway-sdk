# Design

## Context

See [proposal.md](proposal.md) for motivation and the [JSON source specification](specs/json-source/spec.md) for observable requirements. `FAQSource` already adapts source-specific data to `DefaultSemanticRetriever` and maps its result to `KnowledgeResult`. The retriever owns vector validation, initialization, ranking, and confidence. Its `search` cannot infer source documents that were never passed to `initialize`, so the adapter must initialize its projected documents before searching.

The repository currently has a shared retriever and FAQ adapter. MarkdownSource is specified by an existing change but is not present in the implementation; JsonSource does not require it.

## Goals / Non-Goals

**Goals:**
- Demonstrate a second record-oriented adapter using the same retrieval engine and gateway contract.
- Give callers a small, typed configuration and deterministic, testable record projection.
- Contain source-specific validation, answer mapping, and identity within the adapter.

**Non-Goals:**
- Inferring schemas, recursively searching unspecified values, traversing arrays, or providing JSONPath, wildcards, filters, or result aggregation.
- Fetching or synchronizing datasets, incremental updates, vector persistence, or a new retrieval algorithm.
- Changing the public gateway response, threshold semantics, or exposing retrieval internals and provenance.

## Decisions

### Public configuration

Add the following source-specific exports at the package root, keeping retrieval contracts private:

```ts
type JsonValue = null | boolean | number | string | JsonValue[] | JsonRecord;
interface JsonRecord {
  [key: string]: JsonValue;
}
interface JsonSourceOptions {
  records: readonly JsonRecord[];
  searchableFields: readonly string[];
  answerField: string;
  embeddingService?: EmbeddingService;
  invalidRecordPolicy?: "error" | "skip";
  retainRecord?: boolean;
}
interface JsonSourceDiagnostic {
  readonly recordIndex: number;
  readonly code: "invalid_json" | "invalid_answer" | "invalid_searchable_field";
  readonly path?: string;
}
```

`JsonSource` implements `KnowledgeSource` with the same lifecycle and result signature as `FAQSource`, plus `getDiagnostics(): readonly JsonSourceDiagnostic[]`. The injected service is used as supplied; otherwise instantiate `BrowserEmbeddingService`, preserving its existing model-sharing behavior. Arrays and objects are valid JSON values in unselected fields, but searchable leaves accept only the scalar values specified in the capability. The answer must be a non-blank string and is returned without trimming.

### Paths and validation

Interpret both field options as dot-separated object-key segments, with `\.` for a literal dot and `\\` for a literal backslash. Reject empty segments, unsupported escapes, dangling escapes, and duplicate parsed searchable paths at construction. Resolve each segment using own properties, including keys such as `__proto__`, without consulting prototypes. Missing, null, and scalar intermediate values resolve as missing; an intermediate array invalidates the record. Arrays and wildcards are not traversed; selected array or object leaves remain invalid searchable values. Use the original configured path as the embedding label.

This adds modest parsing and validation complexity but supports common nested enterprise records without forcing callers to flatten them. Unlike JSONPath, the restricted grammar has deterministic single-value resolution and requires no query engine. Validate JSON recursively, rejecting non-finite numbers, undefined, functions, non-JSON object instances, and cycles even in unselected fields; accept plain objects and arrays. Treat input as potentially untrusted runtime data despite its TypeScript types.

### Invalid records and diagnostics

Validate configuration unconditionally and throw `TypeError` before embeddings on invalid configuration. Default `invalidRecordPolicy` to `error`, failing construction for the first invalid record. With `skip`, validate every record before index initialization, retain valid records in original relative order, and expose one diagnostic per rejected record through `getDiagnostics()`. Use original zero-based record indices and the reason codes shown above; choose `invalid_json`, then `invalid_answer`, then `invalid_searchable_field` when multiple categories apply. For field errors, report the first failing configured path in configuration order; never include record values. Diagnostics are immutable snapshots in index order and are available immediately, including when all records are rejected. An all-rejected collection searches as empty with diagnostics, not as a successful complete import.

Partial ingestion applies only to invalid input records. An embedding rejection or invalid vector still fails the whole initialization and installs no index; it is not converted into a skipped record. Strict-by-default avoids silently incomplete enterprise knowledge, while an explicit skip mode lets applications inspect and reconcile imperfect datasets. `getDiagnostics()` is source-specific and does not change gateway response or metrics contracts.

### Projection and retrieval

At construction validate options and records, then project each accepted record in input order to a source document. Include usable searchable paths in configured order as `path: value` lines, omitting missing, null, and whitespace-only strings. Preserve non-empty string values verbatim and use JavaScript `String` for finite numbers and booleans. Snapshot the text and answer, not caller-owned mutable records or arrays.

```text
records + field configuration
  --> validate and snapshot
  --> SourceDocument { id, text, payload: { answer, optional record }, metadata }
  --> DefaultSemanticRetriever.initialize(documents)
query --> DefaultSemanticRetriever.search(query)
      --> { answer: document.payload.answer, confidence }
```

Use a source-local identity such as `json:${index}` and internal metadata containing the original registration ordinal; preserve both in the indexed document and result even when earlier records are skipped. The identity is deterministic for the same registration order, not a durable business identifier. With `retainRecord: true`, retain a deep, immutable copy of the complete validated record in the internal payload; default to no complete-record retention. Never expose record or metadata in `KnowledgeResult`, and embed only configured search values, not the retained record. Full snapshots create a possible foundation for future context retrieval but do not themselves create a public context, citation, or stable business-identity API.

One document per record keeps record answers atomic and preserves input-order ties. An alternative of embedding each field separately could improve some queries but would require aggregation and change ranking semantics, so it is deferred. Only configured search fields enter the embedding text; applications should avoid putting secrets in those fields or answer fields, especially when injecting a remote embedding provider.

### Lifecycle and integration

Follow the FAQ adapter: `initialize()` supplies the snapshot documents to one retriever instance; `search()` initializes first and then calls the retriever's single-result search. An empty or all-rejected source returns `null` without an embedding. The retriever handles concurrent initialization, atomic installation, retries, finite/dimensional validation, deterministic ranking, and `(score + 1) / 2` confidence; the adapter must not duplicate those policies or change errors. Gateway source-failure isolation remains the gateway's responsibility during search; a source initialization rejection still rejects gateway initialization before routing.

The alternative of a source-specific index or direct cosine ranking duplicates shared logic and violates the architectural constraint. A generic inheritance framework is also unnecessary for this adapter; share the existing retriever instead.

### Package and privacy boundary

Export the source, configuration, JSON, and diagnostic types additively, with ESM, CJS, and declaration consumer checks. Keep internal retrieval types private and add a README example using local records and an optional injected embedding service. The default browser embedding path keeps indexed text and queries local; a caller-supplied service controls its own data handling and may transmit them. Record retention increases memory use and may keep sensitive unselected fields in memory; diagnostics must not disclose field values.

## Risks / Trade-offs

- [Path syntax can be ambiguous or unsafe] -> Define escaping and own-property-only traversal, reject malformed paths and arrays, and test nested, literal, and prototype-sensitive keys.
- [Labels and values may contain newlines or colons] -> Preserve them as text rather than claiming the projection is reversible; test exact embedding input and document the format.
- [Partial indexing can hide missing knowledge] -> Default to strict mode; require explicit opt-in and stable value-free diagnostics, including for all-invalid input.
- [Semantic confidence is not a calibrated probability] -> Reuse the existing transform and gateway threshold semantics without changing their meaning.
- [Large datasets or full record snapshots consume memory and retain sensitive data] -> Default full-record retention off, snapshot only on opt-in, and defer scaling mechanisms until measured requirements exist.
- [Injected services may transmit sensitive text] -> Document that only default local processing has the browser-local behavior; callers choose and govern injected services.

## Migration Plan

1. Add source-local types, validation, projection, and a retriever-backed adapter with focused tests.
2. Add package-root exports, a structured-data example, and gateway and package-consumer checks.
3. Run focused and full tests, strict type checks, builds, and OpenSpec validation.

There is no persisted index or gateway migration. Roll back by removing the additive source and exports; existing sources and gateway behavior remain unchanged.