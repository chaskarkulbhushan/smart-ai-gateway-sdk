import { BrowserEmbeddingService } from "../embeddings/BrowserEmbeddingService.js";
import type { KnowledgeResult } from "../models/KnowledgeResult.js";
import type { SourceDocument } from "../retrieval/RetrievalContracts.js";
import { createContextSourceAdapter } from "../retrieval/ContextSourceAdapter.js";
import { registerContextSource } from "../retrieval/ContextSourceRegistry.js";
import {
  DefaultSemanticRetriever,
  type SemanticRetriever,
} from "../retrieval/SemanticRetriever.js";
import type { KnowledgeSource } from "./KnowledgeSource.js";
import { createMarkdownChunks } from "./MarkdownSourceChunker.js";
import type { MarkdownDocument, MarkdownSourceOptions } from "./MarkdownSourceTypes.js";

interface MarkdownPayload {
  readonly answer: string;
}

interface MarkdownMetadata {
  readonly documentId: string;
  readonly reference: string | undefined;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly headingPath: readonly string[];
  readonly headingDepth: number;
  readonly chunkIndex: number;
}

export class MarkdownSource implements KnowledgeSource {
  private readonly documents: readonly SourceDocument<MarkdownPayload, MarkdownMetadata>[];
  private readonly retriever: SemanticRetriever<MarkdownPayload, MarkdownMetadata>;

  constructor(options: MarkdownSourceOptions) {
    if (!options || typeof options !== "object" || !Array.isArray(options.documents)) {
      throw new TypeError("MarkdownSource requires a documents array.");
    }

    const suppliedIds = new Set<string>();
    this.documents = options.documents.flatMap((document, documentIndex) => {
      validateDocument(document, suppliedIds, documentIndex);

      const documentId = document.id ?? `markdown-document:${documentIndex}`;
      const identity = document.id === undefined
        ? `generated:${documentIndex}`
        : `provided:${encodeURIComponent(document.id)}`;
      const content = normalizeLineEndings(document.content);
      return createMarkdownChunks(content).map((chunk) => {
        const metadata: MarkdownMetadata = {
          documentId,
          reference: document.reference,
          metadata: Object.freeze({ ...(document.metadata ?? {}) }),
          headingPath: chunk.headingPath,
          headingDepth: chunk.headingDepth,
          chunkIndex: chunk.chunkIndex,
        };
        return {
          id: `markdown:${identity}:chunk:${chunk.chunkIndex}`,
          text: chunk.searchableText,
          payload: { answer: chunk.answer },
          metadata,
        };
      });
    });
    this.retriever = new DefaultSemanticRetriever(
      options.embeddingService ?? new BrowserEmbeddingService(),
    );
    registerContextSource(this, createContextSourceAdapter({
      sourceName: "MarkdownSource",
      retriever: this.retriever,
      initialize: () => this.initialize(),
      mapResult: (result) => ({
        evidence: result.document.payload.answer,
        documentId: result.document.metadata.documentId,
        chunkId: result.document.id,
        documentMetadata: { ...result.document.metadata },
      }),
    }));
  }

  initialize(): Promise<void> {
    return this.retriever.initialize(this.documents);
  }

  async search(query: string): Promise<KnowledgeResult | null> {
    if (this.documents.length === 0) {
      return null;
    }
    await this.initialize();
    const result = await this.retriever.search(query);
    return result
      ? { answer: result.document.payload.answer, confidence: result.confidence }
      : null;
  }

  getName(): "MarkdownSource" {
    return "MarkdownSource";
  }
}

function validateDocument(
  document: MarkdownDocument,
  suppliedIds: Set<string>,
  documentIndex: number,
): void {
  if (!document || typeof document !== "object" || typeof document.content !== "string") {
    throw new TypeError(`Markdown document at index ${documentIndex} requires string content.`);
  }
  if (document.id !== undefined) {
    if (typeof document.id !== "string" || document.id.trim().length === 0) {
      throw new TypeError(`Markdown document at index ${documentIndex} has an invalid id.`);
    }
    if (suppliedIds.has(document.id)) {
      throw new TypeError(`Duplicate Markdown document id: ${document.id}`);
    }
    suppliedIds.add(document.id);
  }
  if (document.reference !== undefined && typeof document.reference !== "string") {
    throw new TypeError(`Markdown document at index ${documentIndex} has an invalid reference.`);
  }
}

function normalizeLineEndings(content: string): string {
  return content.replace(/\r\n?/g, "\n");
}
