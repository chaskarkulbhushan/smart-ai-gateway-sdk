# markdown-source Specification

## Purpose

Defines a local semantic knowledge source for Markdown documents, preserving source text and heading context while returning relevant chunks through the existing knowledge-source contract.

## Requirements

### Requirement: Markdown source exposes a stable public construction contract
The SDK MUST export `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument` from its package root. `MarkdownSourceOptions` MUST accept a required `documents` array and optional `embeddingService`.

#### Scenario: Construct a Markdown source
- **GIVEN** a consumer imports the Markdown source types from the package root
- **WHEN** it constructs `MarkdownSource` with documents and optionally supplies an embedding service
- **THEN** the source implements `KnowledgeSource` and reports the name `MarkdownSource`

#### Scenario: Represent a Markdown document
- **GIVEN** a consumer provides a Markdown document
- **WHEN** the source validates the public document shape
- **THEN** `content` is required as a string, while `id`, `reference`, and `metadata` are optional, with absent metadata treated as an empty object

### Requirement: Markdown documents generate stable internal identity
The SDK MUST preserve a supplied document id and MUST generate a deterministic source-local id from document registration order when no id is supplied.

#### Scenario: Retain supplied identity
- **GIVEN** a document has an id and reference
- **WHEN** chunks are created
- **THEN** each chunk retains the source document identity and reference in internal metadata

#### Scenario: Generate missing identity
- **GIVEN** a document has no id
- **WHEN** documents are registered in the same order in repeated source instances
- **THEN** the generated document and chunk identities are stable for that input order

### Requirement: Markdown headings define chunk boundaries
The SDK MUST start a new chunk at every ATX or setext heading and close the previous section at the next heading regardless of heading level.

#### Scenario: Preamble before a heading
- **GIVEN** a document has non-whitespace content before its first heading
- **WHEN** the source creates chunks
- **THEN** that content forms one preamble chunk with document metadata and no heading path

#### Scenario: Nested and skipped heading levels
- **GIVEN** a heading path moves from level 2 to level 4 and later returns to level 2
- **WHEN** chunks and metadata are created
- **THEN** the level-4 chunk has level 2 then level 4 in its heading path, skipped levels create no placeholders, and the later level 2 replaces the prior path at level 2 and deeper

#### Scenario: Repeated heading level
- **GIVEN** two headings of the same level occur in order
- **WHEN** chunks are created
- **THEN** the second heading closes the first section and replaces the prior heading at that level in the active path

#### Scenario: Heading-only section
- **GIVEN** a heading is followed only by another heading or the end of the document
- **WHEN** chunks are created
- **THEN** a chunk is retained for the heading with an answer containing that heading and no invented body text

#### Scenario: Setext heading
- **GIVEN** a document contains a setext heading
- **WHEN** chunks are created
- **THEN** the heading is a section boundary and its original heading text and underline remain in the answer

#### Scenario: Document without headings
- **GIVEN** a document contains non-whitespace Markdown but no headings
- **WHEN** chunks are created
- **THEN** the complete document forms one chunk with document-level metadata

#### Scenario: Whitespace-only document
- **GIVEN** a document has no non-whitespace content
- **WHEN** the source initializes
- **THEN** the document produces no chunk and requests no document embedding for that document

### Requirement: Markdown answers preserve source formatting
The SDK MUST return a matched chunk as Markdown source text, not rendered HTML or parser-generated prose. It MUST normalize CRLF and CR line endings to LF and remove only blank lines at chunk boundaries.

#### Scenario: Return a heading section
- **GIVEN** a matched chunk begins with a heading and contains paragraph text
- **WHEN** the source maps the match to a knowledge result
- **THEN** the answer contains the original heading syntax and paragraph Markdown in source order

#### Scenario: Preserve Markdown syntax
- **GIVEN** a matched chunk contains emphasis, links, lists, or inline code
- **WHEN** the source returns the chunk
- **THEN** Markdown delimiters and destinations are preserved rather than converted to plain text or HTML

#### Scenario: Preserve fenced code
- **GIVEN** a matched chunk contains a fenced code block with an info string
- **WHEN** the source returns the chunk
- **THEN** the opening fence, info string, code body, and closing fence are preserved exactly except for line-ending normalization

### Requirement: Markdown search uses the existing gateway result contract
The SDK MUST rank Markdown chunks semantically, use `(score + 1) / 2` for confidence, and map the best match to the existing `KnowledgeResult` shape.

#### Scenario: Find relevant prose or code
- **GIVEN** a chunk contains prose or code semantically relevant to a query
- **WHEN** the source searches the query
- **THEN** it returns the complete matched chunk as `answer` and its normalized confidence without exposing retrieval metadata

#### Scenario: No searchable Markdown content
- **GIVEN** all configured documents are empty or whitespace-only
- **WHEN** the source initializes or is searched
- **THEN** it returns no result and does not request document or query embeddings

### Requirement: Markdown retrieval preserves provenance metadata internally
The SDK MUST retain document id, reference, consumer metadata, heading path, heading depth, and chunk ordinal with each indexed chunk and retrieval result without adding fields to `KnowledgeResult`.

#### Scenario: Retrieve a Markdown section
- **GIVEN** a matched chunk belongs to a configured document and heading
- **WHEN** the source maps the retrieval result
- **THEN** the internal result retains its provenance fields while the public knowledge result remains `{ answer, confidence }`
