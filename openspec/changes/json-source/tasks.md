# Tasks

## 1. JSON Contract and Projection

- [x] 1.1 Add `JsonValue`, `JsonRecord`, `JsonSourceOptions`, and `JsonSourceDiagnostic` with the specified policies and readonly configuration arrays; verify TypeScript tests accept the documented construction shape and nested JSON values.
- [x] 1.2 Implement path parsing and own-property resolution for search and answer fields; verify nested fields, escaped dots and backslashes, top-level keys, missing and scalar intermediates, inherited and prototype-sensitive keys, invalid escapes, duplicate paths, array traversal, and selected arrays/objects.
- [x] 1.3 Implement synchronous configuration and recursive JSON validation; verify invalid configuration always throws and strict mode rejects missing or blank answers, unusable searchable fields, non-finite numbers, undefined, functions, non-JSON objects, and cycles before embeddings, while accepting empty records and valid unselected structured values.
- [x] 1.4 Add opt-in invalid-record skipping and immutable value-free `getDiagnostics()` snapshots; verify original indices, reason codes and precedence, optional configured paths, ordering, mixed and all-invalid inputs, no embedding of rejected records, and default strict behavior.
- [x] 1.5 Project each accepted record to one ordered source document with deterministic identity based on its original index, internal ordinal metadata, and snapshotted answer and text; verify exact path order and labels, scalar rendering, omitted values, embedded newlines/colons, skipped-record ties, and caller mutations.
- [x] 1.6 Add opt-in full-record retention with an independent immutable snapshot in the internal retrieval payload; verify nested input mutation cannot alter retained records, default retention is off, and unselected fields never enter embedding text or public results.

## 2. Shared Retrieval Adapter

- [x] 2.1 Implement `JsonSource` as a `KnowledgeSource` backed by `DefaultSemanticRetriever`, with injected or default browser embedding service; verify the source name, exact answer mapping, normalized confidence, deterministic ties, and one embedding per document using controlled embeddings.
- [x] 2.2 Implement explicit and search-triggered initialization and empty-source behavior through the shared retriever; verify no embeddings for empty or all-rejected inputs, repeated and concurrent initialization, atomic failure even in skip mode, retry, and invalid or mismatched document and query vector behavior in source tests.
- [x] 2.3 Verify internal identity and metadata accompany the matched retrieval document without leaking record data, scores, vectors, or provenance into `KnowledgeResult`; verify a valid query succeeds after a query-embedding failure.

## 3. Public API and Documentation

- [x] 3.1 Export the source and its public types from the package root without exposing retrieval internals; verify existing public API tests and TypeScript consumer tests cover both prior exports and the additive construction contract.
- [x] 3.2 Add a README structured-record example covering nested and escaped paths, scalar and array limitations, invalid-record diagnostics, optional full-record retention, optional embedding injection, and data-handling implications; verify the example type-checks and its documented result shape matches the source contract.

## 4. Integration Validation

- [x] 4.1 Add gateway integration tests combining JSON with another source; verify best-result selection, threshold equality and below-threshold escalation, search-time failure isolation, initialization failure propagation, matched source, response shape, and metrics remain unchanged.
- [x] 4.2 Run the full test suite and strict TypeScript checks; verify existing FAQ, retrieval, router, gateway, and public API behavior remains compatible.
- [x] 4.3 Build ESM, CJS, and declarations and run package-consumer smoke checks; verify `JsonSource` is constructible from the package root and retrieval internals do not leak through public declarations.
- [x] 4.4 Run `openspec validate json-source --strict`; verify the change and all requirement scenarios validate.