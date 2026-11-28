# Spec Delta

## MODIFIED Requirements

### Requirement: Markdown source exposes a stable public construction contract
The SDK MUST export `MarkdownSource`, `MarkdownSourceOptions`, and `MarkdownDocument` from its package root. `MarkdownDocument` MUST have required string `content` and optional string `id`, optional string `reference`, and optional readonly string-keyed metadata. `MarkdownSourceOptions` MUST have a required readonly `documents` array and optional `embeddingService`. `MarkdownSource` MUST implement `KnowledgeSource` and report the name `MarkdownSource`.

#### Scenario: Construct a Markdown source
- **GIVEN** a consumer imports the Markdown source types from the package root
- **WHEN** it constructs `new MarkdownSource({ documents: [...] })` with valid documents and optionally supplies an embedding service
- **THEN** the source implements `KnowledgeSource`, reports `MarkdownSource`, and accepts an empty documents array

#### Scenario: Represent a Markdown document
- **GIVEN** a consumer provides a Markdown document
- **WHEN** the source validates the public document shape
- **THEN** `content` is required as a string, `id`, `reference`, and `metadata` are optional, and absent metadata is treated as an empty object

#### Scenario: Reject invalid document configuration
- **GIVEN** options or a document is absent, `documents` is not an array, a content value is not a string, an explicitly supplied id is not a non-empty string, or a reference is not a string
- **WHEN** the source is constructed
- **THEN** it throws `TypeError` synchronously before requesting any embedding

#### Scenario: Use the default embedding service
- **GIVEN** a non-empty source omits `embeddingService`
- **WHEN** it initializes or searches
- **THEN** it uses the SDK's existing default browser embedding service

### Requirement: Markdown documents generate stable internal identity
The SDK MUST retain each supplied document id and MUST generate a deterministic source-local document id from its zero-based registration index when an id is absent. Supplied document ids MUST be unique within one source. Each chunk MUST have a deterministic source-local identity based on document identity and zero-based chunk order; identities and provenance MUST remain internal.

#### Scenario: Retain supplied identity
- **GIVEN** a document has an id and reference
- **WHEN** chunks are created
- **THEN** each chunk retains the supplied document id and reference in internal metadata

#### Scenario: Generate missing identity
- **GIVEN** one or more documents omit ids
- **WHEN** documents are registered in the same order in repeated source instances
- **THEN** generated document and chunk identities are stable for that input order

#### Scenario: Reject duplicate document ids
- **GIVEN** two documents in one source have the same supplied id
- **WHEN** the source is constructed
- **THEN** it throws `TypeError` before requesting any embedding

#### Scenario: Distinguish repeated headings
- **GIVEN** a document contains equal heading text more than once
- **WHEN** chunks are created
- **THEN** each occurrence has a distinct deterministic chunk identity based on its ordinal

### Requirement: Markdown headings define chunk boundaries
The SDK MUST create one ordered chunk for each ATX or setext heading and one preamble chunk for non-whitespace content before the first heading. A heading starts its chunk and the next heading at any depth ends it. A non-empty document without headings MUST form one chunk; whitespace-only documents MUST form none.

#### Scenario: Preamble before a heading
- **GIVEN** a document has non-whitespace content before its first heading
- **WHEN** the source creates chunks
- **THEN** that content forms one preamble chunk with an empty heading path and heading depth zero

#### Scenario: Nested and skipped heading levels
- **GIVEN** heading levels move from level 2 to level 4 and later return to level 2
- **WHEN** chunks and metadata are created
- **THEN** the level-4 chunk has the level-2 and level-4 headings in its path, skipped levels add no placeholders, and the later level-2 heading replaces that level and deeper in the active path

#### Scenario: Repeated heading level
- **GIVEN** two headings of the same level occur in order
- **WHEN** chunks are created
- **THEN** the second heading closes the first section and replaces the prior heading at that level in the active path

#### Scenario: Heading-only section
- **GIVEN** a heading is followed only by another heading or the end of the document
- **WHEN** chunks are created
- **THEN** a chunk is retained for that heading and its answer contains the heading without invented body text

#### Scenario: Setext heading
- **GIVEN** a document contains a valid setext heading
- **WHEN** chunks are created
- **THEN** the heading starts a section, contributes its parsed text to the heading path, and its original text and underline remain in the answer

#### Scenario: ATX heading
- **GIVEN** a document contains an ATX heading
- **WHEN** chunks are created
- **THEN** the heading starts a section and its original marker, spacing, text, and optional closing markers remain in the answer

#### Scenario: Document without headings
- **GIVEN** a document contains non-whitespace Markdown but no headings
- **WHEN** the source creates chunks
- **THEN** the complete non-whitespace document content forms one chunk with document-level metadata and an empty heading path

#### Scenario: Whitespace-only document
- **GIVEN** a document has no non-whitespace content
- **WHEN** the source initializes or searches
- **THEN** the document produces no chunk and requests no document embedding

#### Scenario: Multiple documents
- **GIVEN** the source contains multiple documents with chunks
- **WHEN** it creates the retrieval collection
- **THEN** chunks are ordered by document registration order and then by source order within each document

### Requirement: Markdown answers preserve source formatting
The SDK MUST return a matched chunk as its original Markdown source slice, not rendered HTML or parser-generated prose. It MUST normalize CRLF and CR line endings to LF and remove only whitespace-only lines at the chunk's outer boundaries.

#### Scenario: Return a heading section
- **GIVEN** a matched chunk begins with a heading and contains paragraph text
- **WHEN** the source maps the match to a knowledge result
- **THEN** the answer contains the original heading syntax and paragraph Markdown in source order

#### Scenario: Preserve Markdown syntax
- **GIVEN** a matched chunk contains emphasis, links, lists, or inline code
- **WHEN** the source returns the chunk
- **THEN** Markdown delimiters, link labels and destinations, list markers, and inline-code delimiters are preserved rather than converted to plain text or HTML

#### Scenario: Preserve fenced code
- **GIVEN** a matched chunk contains a fenced code block with an info string
- **WHEN** the source returns the chunk
- **THEN** opening and closing fences, info string, code body, and interior blank lines are preserved exactly except for line-ending normalization

#### Scenario: Normalize line endings and trim chunk boundaries
- **GIVEN** a source slice uses CRLF or CR line endings and has blank lines around its content
- **WHEN** it is returned as an answer
- **THEN** line endings are LF, outer whitespace-only lines are removed, and every non-boundary character and interior blank line is retained

#### Scenario: Preserve a heading-only answer
- **GIVEN** a matched section contains only its heading
- **WHEN** the answer is returned
- **THEN** it contains the original heading source and no generated body text

### Requirement: Markdown search uses the existing gateway result contract
The SDK MUST build searchable text deterministically from the parsed heading path and Markdown content, delegate embedding, ranking, confidence, and tie ordering to the existing semantic retriever, and map its best match to `{ answer, confidence }`. Markdown MUST NOT use source-specific scoring or change gateway behavior.

#### Scenario: Build searchable text from a section
- **GIVEN** a chunk has a heading path and supported Markdown content
- **WHEN** its searchable text is created
- **THEN** parsed heading labels appear first in ancestor-to-current order, followed by the chunk body, with non-empty blocks separated by one LF

#### Scenario: Convert supported Markdown constructs for search
- **GIVEN** a chunk contains headings, paragraphs, lists, inline code, fenced code, links, or emphasis
- **WHEN** searchable text is created
- **THEN** visible text and code literals are included in source order, list markers and emphasis delimiters are omitted, link labels are included but destinations and titles are omitted, fenced-code bodies are included without fences or info strings, and empty blocks are omitted

#### Scenario: Find relevant prose or code
- **GIVEN** a chunk contains prose or code semantically relevant to a query
- **WHEN** the source searches the query
- **THEN** it returns the complete matched source chunk as `answer` and the retriever-provided confidence without exposing retrieval metadata

#### Scenario: Preserve shared ranking behavior
- **GIVEN** chunks have equal semantic scores or one chunk has a higher score
- **WHEN** the source searches
- **THEN** the shared retriever selects the first registered chunk among equal scores and supplies the same score-to-confidence transformation used by other sources

#### Scenario: No searchable Markdown content
- **GIVEN** all configured documents are empty or whitespace-only
- **WHEN** the source initializes or is searched
- **THEN** it returns no result and does not request document or query embeddings

#### Scenario: Preserve gateway behavior
- **GIVEN** a Markdown result is registered with the gateway
- **WHEN** the gateway evaluates it with other knowledge sources
- **THEN** existing source selection, confidence thresholds, escalation, failure isolation, metrics, and public response shapes apply unchanged

### Requirement: Markdown retrieval preserves provenance metadata internally
The SDK MUST retain document id, optional reference, consumer metadata, heading path, heading depth, and zero-based chunk index with each indexed chunk and retrieval result. It MUST NOT expose these fields through `KnowledgeResult` or gateway responses.

#### Scenario: Retrieve a Markdown section
- **GIVEN** a matched chunk belongs to a configured document and heading
- **WHEN** the source maps the retrieval result
- **THEN** the internal result retains its provenance fields while the public knowledge result remains exactly `{ answer, confidence }`

#### Scenario: Metadata is omitted
- **GIVEN** a document has no consumer metadata or reference
- **WHEN** its chunk is indexed
- **THEN** internal metadata represents absent consumer metadata as an empty object and absent reference as undefined without adding public result fields

## ADDED Requirements

### Requirement: Markdown parser edge cases have deterministic outcomes
Markdown parsing MUST be permissive for malformed input and MUST NOT silently truncate large source chunks. Parsing or embedding failures MUST follow the existing source and semantic-retrieval failure contracts.

#### Scenario: Malformed Markdown
- **GIVEN** a document has unmatched delimiters, an unclosed fenced code block, or another malformed construct
- **WHEN** it is parsed
- **THEN** the parser treats the construct as literal or unfinished Markdown according to its parsing rules, preserves the original slice as the answer, and does not reject the document solely for malformed syntax

#### Scenario: Unclosed fenced code block
- **GIVEN** a fenced code block has an opening fence but no closing fence before end of document
- **WHEN** chunks and searchable text are created
- **THEN** the remaining content is treated as code through end of document and the answer preserves the opening fence and all remaining source text

#### Scenario: Very large document
- **GIVEN** a document or heading section is larger than typical documentation input
- **WHEN** the source parses and indexes it
- **THEN** the source applies no undocumented truncation or arbitrary size cap, preserves heading-based chunking, and propagates any embedding-service failure without installing a partial index

#### Scenario: All documents produce no chunks
- **GIVEN** the documents array is empty or every document is whitespace-only
- **WHEN** the source initializes or searches
- **THEN** it returns no result without requesting document or query embeddings