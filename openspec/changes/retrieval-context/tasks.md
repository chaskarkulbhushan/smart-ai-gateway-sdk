# Tasks

## 1. Context Contracts

- [x] 1.1 Add `ContextMatch`, `RetrievalContext`, diagnostics, and source-adapter contracts; verify type tests cover evidence, source/document/chunk identities, metadata, source/context ranks, score, confidence, failures, and summary counts.
- [x] 1.2 Add a module-private registry for context-capable source instances; verify built-in registrations can be resolved by instance, repeated instances remain distinguishable by registration position, unsupported custom sources are not participants, and no registry API leaks publicly.

## 2. Built-in Source Adapters

- [x] 2.1 Register an FAQ context adapter that delegates to the existing retriever's `searchMany()` and maps answer evidence/document identity; verify exact answer text, source-local rank, score, confidence, and empty metadata mapping.
- [x] 2.2 Register a JSON context adapter that delegates to its existing retriever and maps answer evidence, record provenance, and retrieval-document identity; verify metadata stays opaque and records are not serialized into diagnostics.
- [x] 2.3 Register a Markdown context adapter that delegates to its existing retriever and maps source-faithful answer text, logical document id, chunk id, heading provenance, score, confidence, and source-local rank; verify no Markdown-specific branching enters the collector.

## 3. Top-k Collection and Deterministic Merge

- [x] 3.1 Implement limit validation and zero/empty/fewer-than-k behavior; verify invalid limits fail before initialization or embedding, zero skips all source work, and empty results produce a valid empty context with zero counts.
- [x] 3.2 Implement concurrent initialization and per-source `searchMany(query, limit)` collection; verify initialization failure rejects with no package and successful calls request no more than the global limit from each retriever.
- [x] 3.3 Merge candidates by descending confidence, source registration index, then source-local rank; verify global top-k truncation, one-based context ranks, stable ties across and within sources, and preservation of repeated documents/chunks without deduplication.
- [x] 3.4 Compute immutable context diagnostics for participating, successful, failed, and contributing sources, match count, Unicode-code-point evidence size, source coverage, and value-free search failure entries; verify no error messages, payloads, vectors, or query data are copied into failure diagnostics.

## 4. Multi-source and Compatibility Tests

- [x] 4.1 Add multi-source aggregation tests combining FAQSource, JsonSource, and MarkdownSource; verify evidence and provenance from every type are retained, ordering is deterministic, and repeated source names remain distinct by registration index.
- [x] 4.2 Add source failure tests for initialization rejection, one failed search with partial results, and all searches failing; verify initialization failures reject, search failures return successful evidence plus stable diagnostics, and all-failed search returns an empty package.
- [x] 4.3 Add gateway integration tests using the same context-capable sources; verify `SmartAIGateway.ask()` still returns the same single winning answer, threshold decision, matched source, metrics, and exact public response shape.
- [x] 4.4 Extend public API tests and built-package consumer checks; verify readonly context result types and `retrieveContext()` are public while registry functions and collector methods remain private.
- [x] 4.5 Package a supported `SmartAIGateway.retrieveContext()` method and readonly result types; verify consumers can retrieve typed, ranked evidence without changing `ask()` responses.

## 5. Integration Validation

- [x] 5.1 Run focused context tests, the complete Vitest suite, and strict TypeScript checks; verify existing semantic retriever, FAQ, JSON, Markdown, Router, gateway, and metrics tests remain green.
- [x] 5.2 Build ESM, CJS, and declarations and run package-consumer smoke checks; verify public context types are available while adapter and collector internals do not leak through declarations or conditional exports.
- [x] 5.3 Run `openspec validate retrieval-context --type change --strict`; verify all requirements and scenarios validate without warnings.