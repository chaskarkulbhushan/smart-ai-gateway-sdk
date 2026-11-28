# Proposal

## Why

Applications need local semantic search over Markdown knowledge such as project documentation, README collections, onboarding guides, architecture documents, runbooks, and developer guides. The existing `markdown-source` capability establishes the intended direction, but an implementation still needs exact parsing, searchable-text, answer-preservation, identity, parser-selection, and compatibility behavior.

## What Changes

- Define the exact `MarkdownDocument`, `MarkdownSourceOptions`, and `MarkdownSource` API, including optional document ids, references, metadata, injected embeddings, and package-root exports.
- Specify deterministic ATX/setext heading chunks, nested heading paths, preambles, heading-only sections, repeated/skipped levels, identity rules, and empty-document handling.
- Define parsed searchable text separately from source-faithful Markdown answers, including code, links, emphasis, line endings, and chunk-boundary trimming.
- Select and justify a Markdown parser against module formats, browser compatibility, TypeScript support, bundle impact, extraction capability, maintenance, and implementation complexity.
- Require delegation to the existing `SemanticRetriever` for embedding, ranking, confidence, ordering, and lifecycle; preserve `KnowledgeResult` and gateway behavior.
- Add explicit behavior for invalid/duplicate document ids, malformed Markdown, multiple documents, and large documents, with parser, retrieval, export, package-format, and API stability acceptance checks.
- Exclude PDF, DOCX, HTML inputs, scraping, hosted knowledge connectors, generation, public citations, vector databases, persistence, and caching.

## Capabilities

### New Capabilities

None. The project already has a durable `markdown-source` capability specification.

### Modified Capabilities

- `markdown-source`: refine the existing contract with exact searchable-text and answer mapping, parser-backed chunking, identity validation, edge-case behavior, and observable compatibility requirements.

## Impact

- Adds a `MarkdownSource` adapter and public types at the package root; existing source, gateway, and result APIs remain unchanged.
- Reuses `KnowledgeSource`, `SemanticRetriever`, and the default browser embedding service; Markdown parsing is isolated behind the source adapter.
- Adds a runtime Markdown parser dependency and, if required by its package, a development-only TypeScript declarations dependency. The built ESM/CJS bundle-size impact must be measured before release.
- Adds focused source/parser tests, root-export and API stability checks, ESM/CJS package-consumer checks, gateway integration coverage, and a README example.