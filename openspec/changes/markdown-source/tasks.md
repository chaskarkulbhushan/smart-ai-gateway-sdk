# Tasks

## 1. Parser Dependency and Adapter

- [x] 1.1 Add the reviewed `markdown-it` runtime dependency and any required declaration package; verify the lockfile resolves the intended dual-format version and the package build succeeds.
- [x] 1.2 Implement a source-local parser adapter configured without rendering, linkification, typographic substitutions, or plugins; verify a parser-focused test exposes block source maps and inline children for headings, paragraphs, lists, links, emphasis, inline code, and fenced code.
- [x] 1.3 Add parser tests for ATX and setext headings, code fences with info strings, heading-like text inside code, unmatched delimiters, and unclosed fences; verify malformed Markdown is accepted and source ranges remain deterministic.

## 2. Public Source Contract and Document Validation

- [x] 2.1 Add `MarkdownDocument` and `MarkdownSourceOptions` with the specified readonly document collection and optional embedding service; verify consumer type tests accept the documented construction shape and reject missing required content at runtime.
- [x] 2.2 Implement `MarkdownSource` validation, source naming, document snapshots, deterministic generated ids, and duplicate-id rejection; verify invalid configuration throws synchronously before any embedding request and caller mutation does not change captured content or top-level metadata.
- [x] 2.3 Add tests for empty collections, empty documents, whitespace-only documents, multiple documents, optional reference/metadata, and duplicate document ids; verify registration order and no embedding requests for documents that produce no chunks.
- [x] 2.4 Add a README example for project Markdown documentation and local gateway registration; verify the example uses the package-root API, returns the existing result shape, and makes no claim that public citations or generation are included.

## 3. Heading Chunking and Text Mapping

- [x] 3.1 Implement source-map-based chunk generation, preambles, no-heading documents, heading paths, level-stack updates, and deterministic chunk ordinals; verify tests cover nested, repeated, skipped, shallower, and heading-only sections.
- [x] 3.2 Implement the exact searchable-text projection for visible inline text, code literals, lists, links, emphasis, heading paths, and block separators; verify exact expected embedding input for each supported Markdown construct and verify URLs, syntax markers, fences, and info strings are omitted as specified.
- [x] 3.3 Implement answer mapping from raw source slices with LF normalization and boundary-only blank-line trimming; verify setext underlines, ATX syntax, link targets, inline delimiters, fenced code, and interior blank lines are preserved exactly.
- [x] 3.4 Add metadata tests for document id, reference, consumer metadata, heading path, heading depth, and zero-based chunk index; verify metadata follows the matched internal retrieval document and is absent from public `KnowledgeResult`.
- [x] 3.5 Add large-document and malformed-source tests; verify there is no silent truncation or arbitrary chunk limit and parser failures do not produce invented answer content.

## 4. Shared Semantic Retrieval and Gateway Integration

- [x] 4.1 Implement `MarkdownSource` initialization/search through the existing `SemanticRetriever` and map the matched source slice to `{ answer, confidence }`; verify controlled embeddings prove ranking and confidence come from the shared retriever with first-in-order tie resolution.
- [x] 4.2 Add lifecycle and semantic retrieval tests for explicit/lazy initialization, concurrent initialization, empty input, document/query embedding failures, atomic index installation, retry, and invalid vectors; verify Markdown introduces no alternate score or confidence behavior.
- [x] 4.3 Add gateway integration tests with Markdown and another source; verify source selection, threshold behavior, escalation, failure isolation, metrics, and public response shapes remain unchanged.

## 5. Package API and Release Validation

- [x] 5.1 Export `MarkdownSource`, `MarkdownDocument`, and `MarkdownSourceOptions` from the package root; verify public API stability tests retain all prior exports and add only the documented Markdown names.
- [x] 5.2 Add built-package ESM import, CommonJS require, and TypeScript declaration consumer tests; verify both conditional package exports construct the source and internal parser/retrieval types do not leak into public declarations.
- [x] 5.3 Verify a browser-target build/import of the parser and source; verify no Node-only dependency or browser runtime error is introduced.
- [x] 5.4 Measure ESM and CJS built entry sizes before and after the parser dependency and record raw and compressed deltas; verify the increase is reviewed against the SDK release budget.
- [x] 5.5 Run focused Markdown tests, the complete Vitest suite, strict TypeScript checks, ESM/CJS builds, and `openspec validate markdown-source --strict`; verify all existing FAQ, JSON, retrieval, gateway, and public API tests remain green.

## Bundle Measurement

Sizes are raw artifact bytes; gzip values use Node.js `zlib.gzipSync`.

- ESM: baseline 21,673 raw / 5,383 gzip bytes; current 28,914 raw / 6,987 gzip bytes; delta +7,241 raw / +1,604 gzip bytes.
- CJS: baseline 23,461 raw / 6,003 gzip bytes; current 30,742 raw / 7,620 gzip bytes; delta +7,281 raw / +1,617 gzip bytes.
- No explicit SDK bundle-size budget is documented in the repository. The measured increase is recorded against the pre-Markdown baseline; maintainers should confirm any external release cap before publishing.