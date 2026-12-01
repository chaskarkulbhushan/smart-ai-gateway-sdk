import { BrowserEmbeddingService } from "../embeddings/BrowserEmbeddingService.js";
import type { EmbeddingService } from "../embeddings/EmbeddingService.js";
import type { FAQEntry } from "../models/FAQEntry.js";
import type { KnowledgeResult } from "../models/KnowledgeResult.js";
import type { SourceDocument } from "../retrieval/RetrievalContracts.js";
import { createContextSourceAdapter } from "../retrieval/ContextSourceAdapter.js";
import { registerContextSource } from "../retrieval/ContextSourceRegistry.js";
import {
  DefaultSemanticRetriever,
  type SemanticRetriever,
} from "../retrieval/SemanticRetriever.js";
import type { KnowledgeSource } from "./KnowledgeSource.js";

export interface FAQSourceOptions {
  entries: FAQEntry[];
  embeddingService?: EmbeddingService;
}

interface FAQPayload {
  answer: string;
}

export class FAQSource implements KnowledgeSource {
  private readonly entries: FAQEntry[];
  private readonly retriever: SemanticRetriever<FAQPayload, undefined>;

  constructor({ entries, embeddingService }: FAQSourceOptions) {
    this.entries = entries.map(({ question, answer }) => ({ question, answer }));
    this.retriever = new DefaultSemanticRetriever<FAQPayload, undefined>(
      embeddingService ?? new BrowserEmbeddingService(),
    );
    registerContextSource(this, createContextSourceAdapter({
      sourceName: "FAQSource",
      retriever: this.retriever,
      initialize: () => this.initialize(),
      mapResult: (result) => ({
        evidence: result.document.payload.answer,
        documentId: result.document.id,
        documentMetadata: {},
      }),
    }));
  }

  initialize(): Promise<void> {
    const documents: SourceDocument<FAQPayload, undefined>[] = this.entries.map(
      (entry, index) => ({
        id: `faq:${index}`,
        text: entry.question,
        payload: { answer: entry.answer },
        metadata: undefined,
      }),
    );
    return this.retriever.initialize(documents);
  }

  async search(query: string): Promise<KnowledgeResult | null> {
    if (this.entries.length === 0) {
      return null;
    }

    await this.initialize();
    const retrieval = await this.retriever.search(query);

    if (!retrieval) {
      return null;
    }

    return {
      answer: retrieval.document.payload.answer,
      confidence: retrieval.confidence,
    };
  }

  getName(): string {
    return "FAQSource";
  }
}