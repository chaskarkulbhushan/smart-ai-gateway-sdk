# Tasks

## 1. Shared Retrieval Core

- [x] 1.1 Add internal generic source-document, indexed-document, retrieval-result, and similarity contracts under `src/retrieval/`; verify type tests cover id, searchable text, payload, metadata, embedding, score, confidence, and one-based rank without adding these types to package-root exports.
- [x] 1.2 Implement shared index initialization and query embedding with empty-index handling, concurrent initialization sharing, atomic index installation, automatic initialization on first search, and retry after failure; verify tests cover concurrent callers, an embedding rejection, no partial index, retry success, query-embedding failure, and one embedding per document per successful run.
- [x] 1.3 Implement vector validation, cosine ranking, the `(score + 1) / 2` confidence transform, deterministic input-order tie breaking, `search`, and `searchMany(limit)`; verify tests cover zero vectors, non-finite values, dimension mismatch, exact ranks and scores, zero and oversized limits, and `RangeError` for negative, fractional, `NaN`, and infinite limits before query embedding.

## 2. FAQ Compatibility Migration

- [x] 2.1 Adapt `FAQSource` to construct retrieval documents and map results while preserving constructor options, `getName()`, empty-source behavior, and `KnowledgeResult`; verify the existing FAQSource test suite passes unchanged.
- [x] 2.2 Add FAQ regression cases for equal-score ordering, initialization failure/retry, and confidence compatibility; verify selected answers and confidence values match the pre-refactor behavior for identical embeddings.

## 3. Markdown Source

- [ ] 3.1 Add `markdown-it` behind a source-local parser adapter after validating its license, browser compatibility, and ESM/CJS TypeScript declarations; verify ESM and CJS builds succeed and the bundle-size change is recorded against the pre-change build.
- [ ] 3.2 Implement deterministic Markdown chunking from parser source maps with preamble, ATX/setext headings, nested and skipped levels, repeated levels, heading-only sections, heading paths, and documents without headings; verify source slices, line-ending normalization, empty documents, stable document/chunk IDs, and metadata with parser tests.
- [ ] 3.3 Implement `MarkdownSource` with `documents` and optional injected/default embedding service, the existing `KnowledgeSource` lifecycle, semantic retrieval, and source-faithful result mapping; verify tests cover auto-initialization, retry, empty input, prose/code matches, confidence, `MarkdownSource` naming, and preservation of headings, Markdown syntax, fence markers, code info strings, and code bodies.
- [ ] 3.4 Export `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument` from the package root and document an example matching the required/optional document fields; verify public API tests retain every existing export, check `getName()` and constructor typing, and type-check the documented package-root example.

## 4. Integration Validation

- [ ] 4.1 Run the complete test suite and strict TypeScript checks; verify FAQ, retrieval, Markdown, and existing gateway/routing tests pass together.
- [ ] 4.2 Build ESM, CJS, and declaration outputs and run a package-consumer smoke test; verify existing public signatures remain compatible, MarkdownSource is constructible from the package root, and retrieval internals do not leak through declarations.
- [ ] 4.3 Run `openspec validate reusable-semantic-retrieval --strict`; verify all change artifacts and requirement scenarios validate without warnings.