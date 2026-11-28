import type { EmbeddingService } from "../embeddings/EmbeddingService.js";

export interface MarkdownDocument {
  content: string;
  id?: string;
  reference?: string;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface MarkdownSourceOptions {
  documents: readonly MarkdownDocument[];
  embeddingService?: EmbeddingService;
}