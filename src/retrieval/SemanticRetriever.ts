import type { EmbeddingService } from "../embeddings/EmbeddingService.js";
import { cosineSimilarity } from "../utils/cosineSimilarity.js";
import type {
  ConfidenceTransform,
  IndexedDocument,
  RetrievalResult,
  SimilarityStrategy,
  SourceDocument,
} from "./RetrievalContracts.js";

export interface SemanticRetriever<TPayload = unknown, TMetadata = unknown> {
  initialize(documents: readonly SourceDocument<TPayload, TMetadata>[]): Promise<void>;
  search(query: string): Promise<RetrievalResult<TPayload, TMetadata> | null>;
  searchMany(
    query: string,
    limit: number,
  ): Promise<readonly RetrievalResult<TPayload, TMetadata>[]>;
}

export const cosineSimilarityStrategy: SimilarityStrategy = {
  compare: cosineSimilarity,
};

export const cosineConfidenceTransform: ConfidenceTransform = (score) =>
  Math.max(0, Math.min(1, (score + 1) / 2));

export class DefaultSemanticRetriever<TPayload = unknown, TMetadata = unknown>
  implements SemanticRetriever<TPayload, TMetadata> {
  private readonly similarity: SimilarityStrategy;
  private readonly confidenceTransform: ConfidenceTransform;
  private sourceDocuments: readonly SourceDocument<TPayload, TMetadata>[] = [];
  private index: readonly IndexedDocument<TPayload, TMetadata>[] = [];
  private initialized = false;
  private initializationPromise: Promise<void> | undefined;

  constructor(
    private readonly embeddingService: EmbeddingService,
    options: {
      similarity?: SimilarityStrategy;
      confidenceTransform?: ConfidenceTransform;
    } = {},
  ) {
    this.similarity = options.similarity ?? cosineSimilarityStrategy;
    this.confidenceTransform =
      options.confidenceTransform ?? cosineConfidenceTransform;
  }

  initialize(
    documents: readonly SourceDocument<TPayload, TMetadata>[],
  ): Promise<void> {
    if (this.initialized) {
      return Promise.resolve();
    }

    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    this.sourceDocuments = [...documents];

    let initialization: Promise<void>;
    initialization = Promise.resolve()
      .then(async () => {
        if (this.sourceDocuments.length === 0) {
          this.index = [];
          this.initialized = true;
          return;
        }

        const embeddings = await Promise.all(
          this.sourceDocuments.map(async (document) =>
            this.embeddingService.getEmbedding(document.text),
          ),
        );

        const indexedDocuments = this.sourceDocuments.map(
          (document, index): IndexedDocument<TPayload, TMetadata> => ({
            ...document,
            embedding: embeddings[index]!,
          }),
        );

        validateIndexedDimension(indexedDocuments);

        this.index = indexedDocuments;
        this.initialized = true;
      })
      .catch((error: unknown) => {
        if (this.initializationPromise === initialization) {
          this.initializationPromise = undefined;
        }
        throw error;
      });

    this.initializationPromise = initialization;
    return initialization;
  }

  async search(query: string): Promise<RetrievalResult<TPayload, TMetadata> | null> {
    const results = await this.searchMany(query, 1);
    return results[0] ?? null;
  }

  async searchMany(
    query: string,
    limit: number,
  ): Promise<readonly RetrievalResult<TPayload, TMetadata>[]> {
    if (
      !Number.isFinite(limit)
      || !Number.isInteger(limit)
      || limit < 0
    ) {
      throw new RangeError("limit must be a finite non-negative integer.");
    }

    if (limit === 0) {
      return [];
    }

    await this.initialize(this.sourceDocuments);

    if (this.index.length === 0) {
      return [];
    }

    const queryEmbedding = await this.embeddingService.getEmbedding(query);
    validateVector(queryEmbedding, "query embedding");

    const vectorLength = this.index[0]!.embedding.length;
    if (queryEmbedding.length !== vectorLength) {
      throw new RangeError(
        `Cannot compare vectors with different lengths (${queryEmbedding.length} and ${vectorLength}).`,
      );
    }

    const ranked = this.index.map((document, documentIndex) => {
      const score = this.similarity.compare(queryEmbedding, document.embedding);
      validateFiniteNumber(score, "similarity score");
      const confidence = this.confidenceTransform(score);
      validateFiniteNumber(confidence, "confidence");

      if (confidence < 0 || confidence > 1) {
        throw new RangeError("confidence must be a finite number between 0 and 1.");
      }

      return {
        document,
        score,
        confidence,
        rank: 0,
        documentIndex,
      };
    });

    ranked.sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }
      return left.documentIndex - right.documentIndex;
    });

    const resultLimit = Math.min(limit, ranked.length);
    return ranked.slice(0, resultLimit).map((item, rankIndex) => ({
      document: item.document,
      score: item.score,
      confidence: item.confidence,
      rank: rankIndex + 1,
    }));
  }
}

function validateIndexedDimension<TPayload, TMetadata>(
  documents: readonly IndexedDocument<TPayload, TMetadata>[],
): void {
  if (documents.length === 0) {
    return;
  }

  const firstLength = documents[0]!.embedding.length;
  for (const document of documents) {
    validateVector(document.embedding, `embedding for document "${document.id}"`);
    if (document.embedding.length !== firstLength) {
      throw new RangeError(
        `Cannot compare vectors with different lengths (${document.embedding.length} and ${firstLength}).`,
      );
    }
  }
}

function validateVector(vector: readonly number[], name: string): void {
  for (const value of vector) {
    validateFiniteNumber(value, name);
  }
}

function validateFiniteNumber(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must contain finite numbers.`);
  }
}
