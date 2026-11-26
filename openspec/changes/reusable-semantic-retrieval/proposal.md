# Proposal

## Why

`FAQSource` currently owns embedding, index initialization, cosine ranking, confidence conversion, and answer mapping in one implementation. Extracting those shared retrieval responsibilities will reduce duplication and provide a stable foundation for semantic FAQ and Markdown sources without changing existing consumer contracts.

## What Changes

- Add an internal generic semantic retrieval engine with indexed documents, metadata, ranked retrieval results, score/confidence separation, and deterministic top-k search.
- Refactor `FAQSource` to use the retrieval engine while preserving its existing behavior, configuration, confidence mapping, and `KnowledgeSource` response.
- Add `MarkdownSource` as a `KnowledgeSource`, using `markdown-it` for browser-compatible tokenization and heading-based chunks that retain paragraphs and fenced code.
- Preserve the current public exports and signatures; add `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument` as backward-compatible package-root exports. Keep the retriever and its internal data contracts private.
- Return matched Markdown as a source-faithful Markdown chunk: include the section heading and body, preserve Markdown inline syntax and fenced-code delimiters, and normalize line endings only. Documents without headings return their complete non-empty content as one chunk.
- Retain document metadata internally to support future provenance and citation workflows without exposing provenance through the public result API in this change.
- Explicitly exclude SharePoint, Confluence, and Jira integrations; provider adapters, including Ollama and Azure OpenAI; vector databases; ANN/HNSW indexing; WebGPU-specific implementations; and dashboard features.

## Capabilities

### New Capabilities

- `semantic-retrieval`: Shared internal indexing, semantic ranking, confidence transformation, and deterministic top-k retrieval used by semantic sources.
- `markdown-source`: Local semantic search over Markdown content using heading-based chunks that preserve paragraph and code-block content.

### Modified Capabilities

None. Existing FAQ response and routing requirements remain unchanged; this change adds reusable internal behavior and a new source capability.

## Impact

- Affects `src/sources/FAQSource.ts`, adds internal retrieval components under `src/retrieval/`, and adds `src/sources/MarkdownSource.ts`.
- Adds public `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument` exports without removing or changing existing exports or signatures. Internal retrieval types are not exported from `src/index.ts`.
- Adds `markdown-it` as the Markdown parser because it provides native ESM and CommonJS exports with matching TypeScript declarations, consistent with the package's current import/require strategy. Its browser compatibility and bundle-size impact must be validated.
- Adds tests for retrieval lifecycle and failures, ranking edge cases, metadata retention, FAQ compatibility, Markdown parsing/search, answer fidelity, and heading-boundary behavior.
- No changes to gateway routing, confidence threshold semantics, escalation behavior, metrics, or provider integrations.