import type { RetrievalResult } from "./RetrievalContracts.js";
import type { SemanticRetriever } from "./SemanticRetriever.js";
import type { ContextSourceAdapter, ContextEvidence } from "./RetrievalContextTypes.js";

export interface ContextEvidenceMapping {
  readonly evidence: string;
  readonly documentId?: string;
  readonly chunkId?: string;
  readonly documentMetadata?: Readonly<Record<string, unknown>>;
}

export interface ContextSourceAdapterOptions<TPayload, TMetadata> {
  readonly sourceName: string;
  readonly sourceMetadata?: Readonly<Record<string, unknown>>;
  readonly retriever: SemanticRetriever<TPayload, TMetadata>;
  readonly initialize: () => Promise<void>;
  readonly mapResult: (
    result: RetrievalResult<TPayload, TMetadata>,
  ) => ContextEvidenceMapping;
}

export function createContextSourceAdapter<TPayload, TMetadata>(
  options: ContextSourceAdapterOptions<TPayload, TMetadata>,
): ContextSourceAdapter {
  return Object.freeze({
    sourceName: options.sourceName,
    sourceMetadata: Object.freeze({ ...(options.sourceMetadata ?? {}) }),
    initialize: options.initialize,
    async searchMany(query: string, limit: number): Promise<readonly ContextEvidence[]> {
      const results = await options.retriever.searchMany(query, limit);
      return Object.freeze(results.map((result) => {
        const mapped = options.mapResult(result);
        return Object.freeze({
          evidence: mapped.evidence,
          documentId: mapped.documentId ?? result.document.id,
          chunkId: mapped.chunkId,
          retrievalDocumentId: result.document.id,
          documentMetadata: Object.freeze({ ...(mapped.documentMetadata ?? {}) }),
          sourceRank: result.rank,
          score: result.score,
          confidence: result.confidence,
        });
      }));
    },
  });
}