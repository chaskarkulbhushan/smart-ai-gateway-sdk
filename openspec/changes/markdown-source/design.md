# Design

## Context

See [proposal.md](proposal.md) for motivation and [specs/markdown-source/spec.md](specs/markdown-source/spec.md) for the behavior contract. The SDK publishes one package-root entry with ESM and CommonJS builds, is browser-first, and already has `KnowledgeSource`, `BrowserEmbeddingService`, and the generic `SemanticRetriever`. `FAQSource` and `JsonSource` adapt source data to that retriever and map matches into the unchanged `KnowledgeResult` shape. The durable `openspec/specs/markdown-source/spec.md` remains untouched by this change; this delta refines the implementation contract for that capability.

## Goals / Non-Goals

**Goals:**
- Parse Markdown once into deterministic heading-based chunks with both a searchable projection and an independently preserved answer slice.
- Keep parsing, chunking, metadata, and answer mapping in a source adapter; share all embedding, ranking, confidence, ordering, and index-lifecycle behavior.
- Preserve existing package entry points and gateway behavior while adding the source API additively.

**Non-Goals:**
- Rendering Markdown to HTML, converting Markdown documents to another format, adding non-Markdown input adapters, or making parser tokens public.
- Adding a new retrieval algorithm, metadata response contract, source-specific score transform, or source-specific index lifecycle.
- Adding arbitrary chunk-size limits, document persistence, or a parser plugin framework.

## Decisions

### Public API and snapshots

Expose these public types and class from `src/index.ts`:

```ts
export interface MarkdownDocument {
  id?: string;
  content: string;
  reference?: string;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface MarkdownSourceOptions {
  documents: readonly MarkdownDocument[];
  embeddingService?: EmbeddingService;
}

export class MarkdownSource implements KnowledgeSource {
  constructor(options: MarkdownSourceOptions);
  initialize(): Promise<void>;
  search(query: string): Promise<KnowledgeResult | null>;
  getName(): "MarkdownSource";
}
```

`id` is optional to allow simple inline document collections; when supplied it must be a non-empty, unique string within the source. Preserve its exact value. Generate a deterministic document id from the original zero-based registration index when absent. Make chunk identity from the source-local document identity plus zero-based chunk ordinal; distinguish caller-supplied and generated identity namespaces internally. `reference` is opaque provenance text. Copy content, id, and reference during construction and shallow-copy the metadata record so changes to the caller's top-level objects cannot change indexed provenance. Metadata values remain opaque and are not recursively cloned.

Do not expose a diagnostic or provenance API. Keep `MarkdownSource`'s return type and `getName()` consistent with the existing source adapters. Omitted `embeddingService` uses `BrowserEmbeddingService`; injected services follow the existing `EmbeddingService` contract.

### Parser evaluation and selection

The comparison below targets current package lines and repository documentation as checked during design. Bundle-size entries are relative, not byte claims; the SDK build measurement is a release gate because tree-shaking and dual output affect actual impact.

| Criterion | markdown-it | marked | micromark |
|---|---|---|---|
| ESM compatibility | Current v15 publishes an ESM import condition. | Current v18 package is ESM-only. | ESM-only, as documented by the project. |
| CJS compatibility | Current v15 publishes a `require` condition and CJS build. | No `require` condition in the current package export map. | No CJS entry; an ESM-to-CJS bridge or a second parser would be needed. |
| Browser support | Explicit browser ESM and UMD export paths. | Browser support with ESM and UMD builds. | Browser-compatible ESM; the project documents browser use. |
| TypeScript support | Current package includes `.d.mts` and `.d.cts` declarations. | Includes `marked.d.ts`. | Includes declarations, but token-level use has lower-level types. |
| Bundle size | Largest of these options in relative terms; several runtime dependencies. | Lightweight parser with a simpler runtime surface. | Smallest core; its project reports approximately 14 KB for the core parser. |
| Heading and code extraction | Structured block tokens include source line maps; headings and fenced code are direct block tokens. | Lexer exposes heading and code tokens, but source slicing needs separate offset recovery. | Concrete positional tokens provide excellent extraction detail, but at a lower abstraction level. |
| Maintenance | Active project; current v15 release and recent repository activity. | Very active project with frequent releases. | Active project with recent releases and extensive CommonMark testing. |
| Implementation complexity here | Moderate-low: token tree plus line maps directly supplies heading boundaries and raw answer slices. | Moderate: useful tokens, but repeated source fragments make reconstructing exact offsets less direct. | High: precise token events are available, but mapping them to semantic blocks and inline searchable text is substantially lower-level. |

Choose `markdown-it`. Its size is a real cost, but direct line maps are the best fit for the higher-risk requirement: answers must be exact source slices even with repeated headings, fenced code, and malformed constructs. Its current conditional exports and browser builds match this repository's dual ESM/CJS, browser-first package. Its block and inline token model exposes headings, code, lists, links, emphasis, and source maps without adding a separate AST conversion layer. The source will call its parser API only; it will never render HTML. Use the parser version whose package provides the reviewed dual-format export map and declaration files, then validate actual ESM, CJS, browser, and bundle outputs in this SDK.

Alternatives were not selected because the current `marked` package is ESM-only and does not provide equivalent source-line maps for raw answer slicing, while `micromark` is ESM-only and its low-level token/event model increases adapter complexity. Neither alternative's smaller size outweighs the direct compatibility and source-position advantages for this package. Re-evaluate only if measured bundle impact fails the release budget or a future package baseline changes.

Parser references reviewed:
- [markdown-it package metadata](https://raw.githubusercontent.com/markdown-it/markdown-it/master/package.json), [token API](https://github.com/markdown-it/markdown-it/blob/master/src/token.ts), and [architecture](https://github.com/markdown-it/markdown-it/blob/master/docs/architecture.md)
- [marked package metadata](https://raw.githubusercontent.com/markedjs/marked/master/package.json) and [project documentation](https://github.com/markedjs/marked)
- [micromark package metadata](https://raw.githubusercontent.com/micromark/micromark/main/packages/micromark/package.json) and [project documentation and size notes](https://github.com/micromark/micromark)

### Parsing, chunking, and source preservation

Normalize document line endings from CRLF and CR to LF once at construction. Pass that normalized string to `markdown-it` with the CommonMark-oriented defaults explicitly configured: do not enable linkification, typographic substitutions, plugins, or HTML rendering. Parse to block tokens and use source line maps for all heading tokens. Do not locate a heading by searching its text; identical headings and heading-like text inside code must not move chunk boundaries.

For each recognized ATX or setext heading, start a chunk at its original source line and end it at the next recognized heading's source line, regardless of level. The parser's block classification prevents heading-looking text in fenced code from becoming a boundary. A non-whitespace preamble before the first heading is a separate chunk; an unheaded document is one chunk; every parsed heading gets a chunk even when no body follows. Remove only whitespace-only lines at each raw chunk's outer boundaries. Preserve the remaining source characters verbatim, including setext underlines, ATX closers, Markdown delimiters, link targets, fence lengths/info strings, code, and interior blank lines.

Maintain a heading stack keyed by heading level. When a new heading at level `L` is encountered, remove active entries at `L` and deeper, then append the new parsed heading label. A jump from level 2 to level 4 retains those two levels without placeholder entries. The metadata path is ancestor-to-current order; repeated headings remain separate chunks because chunk identity is ordinal. Preamble and unheaded chunks use an empty path and depth zero.

### Searchable-text projection

Keep parser-produced answer slices separate from the text passed to embeddings. For each chunk, create ordered text blocks from its body tokens, excluding the heading token that begins the chunk. Convert inline tokens to visible text: include text, decoded character references, inline-code contents, and link label contents; omit emphasis/strong/link delimiters, link destinations/titles, and list markers. Convert soft and hard breaks to LF. For fenced and indented code tokens, include code body only and omit fence markers and info strings. Do not include rendered HTML. Preserve token/source order, trim leading and trailing whitespace from each extracted block, omit empty blocks, and join non-empty blocks with exactly one LF.

Prefix the body projection with the parsed labels from the complete active heading path, one per line in ancestor-to-current order, omitting blank labels. If both path and body are empty, the document has no indexable chunk and is omitted. Heading-only chunks still have searchable text from their heading path. The path supplies inherited context to nested sections, while removing Markdown syntax prevents syntax markers and URL formatting from dominating the embedding input. The public answer remains the normalized raw source slice and is never reconstructed from searchable text.

### Internal documents and retrieval flow

Represent every chunk as one `SourceDocument<Payload, Metadata>`:

```text
MarkdownDocument[]
  -> validate and snapshot source fields
  -> markdown-it block tokens with source maps
  -> ordered heading chunks
  -> { id, searchable text, payload: { raw answer }, provenance metadata }
  -> SemanticRetriever.initialize(documents)
query -> SemanticRetriever.search(query)
      -> { payload.answer, retriever confidence }
      -> KnowledgeResult { answer, confidence }
```

Payload contains only the answer string. Internal metadata contains generated-or-supplied document id, optional reference, a nested consumer metadata snapshot, readonly heading path, heading depth, and zero-based chunk index. Keep this object attached to the retrieval document and result; do not merge any fields into `KnowledgeResult`.

Construct one `DefaultSemanticRetriever` per source with the injected service or the default `BrowserEmbeddingService`. `initialize()` supplies the stable chunk documents. `search()` returns `null` immediately if there are no chunks; otherwise it initializes, calls shared retrieval, and maps the returned raw answer and confidence. Do not calculate cosine similarity, confidence, rank, or ties in `MarkdownSource`. The existing retriever owns concurrent initialization, atomic installation, retries, embedding validation, deterministic input-order ties, and the score-to-confidence transform. No change to `KnowledgeSource`, `KnowledgeResult`, `SmartAIGateway`, or gateway thresholds is needed.

Validate the complete options/document array synchronously before any embeddings. Reject duplicate supplied ids with `TypeError`; generated identities use a separate internal namespace. Preserve document and chunk registration order as the tie order. Empty or whitespace-only documents create no chunks and cause no document embedding. If all documents produce no chunks, search returns `null` without query embedding.

Malformed Markdown is handled by the selected parser's permissive CommonMark behavior. Do not add syntax validation or reject a document only because a delimiter is unmatched. An unclosed fence consumes the remaining source as code. Very large documents have no undocumented truncation or arbitrary source cap; heading sections remain intact and are passed whole to the configured embedding service. A parser or embedding exception propagates from direct source calls, and shared retriever atomicity prevents partial index use. This does not promise that a browser or model can process unbounded inputs; it makes no memory or latency guarantee.

### Package boundary and compatibility

Add only `MarkdownSource`, `MarkdownDocument`, and `MarkdownSourceOptions` to the root exports. Keep parser types and retrieval types internal. Preserve all prior exports and all public gateway/source/result signatures. Add explicit ESM import, CJS require, declaration-consumer, and public API stability checks against built package outputs; a source alias test alone is insufficient to validate conditional package exports. Run an actual browser-target build or browser-compatible import test so a Node-only parser dependency cannot pass unnoticed.

Measure the size of the package's built ESM and CJS entry artifacts before and after the parser dependency. Record the added raw and compressed size in the implementation PR and confirm the SDK's release budget with maintainers if the increase is material; do not substitute the parser's advertised standalone size for the built-package measurement. No generated dependency output or lockfile is changed in this planning-only change.

## Risks / Trade-offs

- [markdown-it adds more bundle weight than the alternatives] -> Measure the actual SDK ESM/CJS artifacts and compressed sizes; keep parser configuration minimal and do not load plugins.
- [Parser token APIs can drift between major versions] -> Pin a reviewed compatible release, isolate parsing in the Markdown adapter, and test source maps, setext headings, and code tokens through public behavior.
- [Search projection differs from source Markdown] -> Specify every included and omitted token category and test the exact embedding input separately from the returned answer.
- [Heading-only and skipped-level chunks can have little body context] -> Prefix the full active heading path and retain heading-only chunks with deterministic identity.
- [A very large unheaded document becomes one oversized embedding input] -> Do not silently truncate or change heading semantics; propagate embedding errors and document that provider/browser limits still apply.
- [Caller metadata may contain mutable nested values] -> Snapshot the top-level record and treat nested values as opaque internal metadata; no metadata is exposed publicly.
- [Dual package output can mask parser format problems in source-level tests] -> Validate the package's built conditional ESM/CJS exports and declarations, not just Vitest's source alias.

## Migration Plan

1. Add the parser dependency and source-local parser/chunk adapter, then add public types and `MarkdownSource` without changing existing exports or source behavior.
2. Verify focused parser, chunking, exact embedding-text, and exact-answer tests before integrating gateway and package-consumer checks.
3. Build ESM, CJS, declarations, and browser-compatible output; record the measured bundle delta and run the complete existing and new test suites.

There is no persisted index or data migration. Roll back by removing the additive Markdown source, exports, tests, documentation, and parser dependency; existing sources, gateway contracts, and stored user data are unaffected.